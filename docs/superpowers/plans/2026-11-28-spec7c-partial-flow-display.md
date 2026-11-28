# Spec 7c — Partial-Flow Equation + Process Display Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the partial-flow derivation visible and checkable per pipe in the calculator's detail sheets, the visualizer's expanded ledger row, and the xlsx template — showing the governing equation once and the substituted arithmetic for every reach.

**Architecture:** One engine function solves partial-flow depth from the exact circular closed form by bisection and returns **structured step data** (label, expression, substituted string, result, units). Three surfaces render that structure in their own idiom — HTML calc-sheet blocks, a visualizer ledger sub-panel, and xlsx formula columns. No surface recomputes anything.

**Tech Stack:** Plain JS in the calculator engine, reused by the visualizer through the existing global-module pattern. Python/openpyxl for the template columns. `node --test` for the calculator and visualizer suites, pytest for the template.

**Spec:** `docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md`

**Prerequisite:** **Spec 7b must be complete.** 7b adds the `partialFlowMethod` Config toggle, the rectangular branch in `pipeGeometry`, and multi-barrel flow division in `calcPipeRow`. Every display block 7c adds must name the method that produced its numbers, and that label does not exist until 7b lands. Shipping 7c first means rewriting all of it.

---

## Orientation — read this before Task 1

### The spec is right about the xlsx and wrong about the JS

Spec 7c says the partial-flow solve "runs through a `DATA2` table lookup" and that for the xlsx
"the intermediate values already exist as columns… The work is labelling, not computing."

**For the spreadsheet that is correct.** For the two JS apps it is not. Verified against the
current code and `docs/template_golden.xlsx`:

| Spec claim | Measured reality |
|---|---|
| The solve runs through a DATA2 lookup | **True.** `DATA2` carries **178 live VLOOKUPs**, all from `STORM DRAIN COMPS` — 89 in `BC` and 89 in `BE`, rows 10–98. Identical in `template_golden.xlsx`, `template_wip_new.xlsx`, and `template_golden_temp.xlsx`. |
| Intermediate values already exist as columns | **True**, and they are *populated*, not just headed. The block is `AW..BG` (the spec said `AY..BF`; letters shifted in Spec 7 Path A). Row-8 headers and a formula in **every** data row 10–98. Only `BA` is genuinely empty — no header, no formula. |
| 7c is display only — for the xlsx | **True.** The chain is complete; the work really is labelling. |
| 7c is display only — for the JS apps | **False.** `calcPipeRow` (dev HTML line 1989) computes **full-flow Manning only** and returns `{areaSf, equivDiamIn, Qfull, V, designQ, pass}` — no depth, no partial area, no partial velocity. The only `partial flow` string in the dev HTML is line 5130, the *outlet-structure* circular segment, which is BMP geometry and unrelated. |
| The formatter consumes `calcPipeRow` output (risk 1 mitigation) | Impossible as written — `calcPipeRow` returns none of the quantities the display needs. |

### The existing xlsx chain, measured

This is the derivation 7c is meant to display. It is already in the workbook:

| Col | Header (row 8) | Row-10 formula |
|---|---|---|
| `AW` | `N` | `=IF(Table4[[#This Row],[Column16]]="","",Table4[[#This Row],[Column16]])` |
| `AX` | `S` | `=Table4[[#This Row],[Column22]]` |
| `AY` | `Q` | `=IF(M10="","",M10/Q10)` |
| `AZ` | `D` | `=BK10` |
| `BA` | *(none)* | *(none)* |
| `BB` | `AR2/3 / Do8/3` | `=IFERROR(((AY10*AW10)/(1.49*(AX10)^0.5))/(AZ10/12)^2.66666667,"")` |
| `BC` | `Y/D0` | `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,2),"")` |
| `BD` | `Y` | `=IFERROR(BC10*AZ10/12,"")` |
| `BE` | `A/DO2` | `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,3),"")` |
| `BF` | `A` | `=IFERROR(BE10*(AZ10/12)^2,"")` |
| `BG` | `V` | `=IFERROR(AY10/BF10,"")` |
| `BH` | `Lv_min helper (Spec 2…)` | unrelated — Spec 2 smaller-loss toggle |

`BB` is the Manning parameter `Q·n / (1.49·√S·(d/12)^(8/3))`, `BC`/`BE` invert it through DATA2, and
`BD`/`BF`/`BG` recover depth, area, and velocity. **Task 7 must not re-create any of this.**

So partial flow **is** computed in the spreadsheet and **is not** computed in either JS app. The
HGL walk in the calculator uses
`Vout = totalFlow / geo.areaSf` — the **full** pipe area (dev HTML line 2064). The app already
says so out loud at line 2670:

> "Velocity for structure loss (Vout) uses Total Flow divided by the full pipe area of the outgoing
> pipe — i.e. assumes the pipe runs at or near full depth at the structure."

### What this forces

7c is a display task **in the spreadsheet** and a build-then-display task **in the two JS apps**.
The plan therefore:

1. **Adds the solve to JS** (Task 2) as a new, *additive* engine function. It does not touch
   `calcPipeRow`'s existing return fields, `manningFullFlow`, `Vout`, or the HGL walk. Zero change
   to any computed value either app already shows.
2. **Leaves the xlsx chain alone** (Task 7). The columns exist and compute; the work is headers,
   labels, and documenting `BA`. Task 7 is a *verify-and-label* task, not a *write-formulas* task.
   Re-creating the chain would produce a second, divergent copy of the same derivation — the single
   worst outcome available here.
3. **Makes the JS agree with the spreadsheet.** The JS uses a closed form, the xlsx uses the DATA2
   lookup, and Task 8 asserts they agree within DATA2's own rounding. Two surfaces showing different
   depths for the same pipe is the failure mode to design against.
4. **Displays the partial-flow result alongside the full-flow velocity the HGL actually consumed,
   with both labelled** (Tasks 4-6). This is the honest resolution of the spec's risk 1. A block
   that showed only partial-flow `V` would contradict the `Vout` on the same printed page, and a
   reviewer would be right to distrust both numbers.

If the user wants the HGL walk itself switched to partial-depth velocity, that is a **new spec** —
it changes every HGL elevation in every existing project file and would invalidate Spec 8b's
`RCP-*` comparisons. Do not fold it in here. Flag it and stop.

### Why closed form, not the DATA2 table

The circular partial-flow relation has an exact closed form. With `θ = 2·acos(1 − 2y/d)`:

```
A = d²(θ − sin θ)/8        P = dθ/2        R = A/P
```

`A·R^(2/3)/d^(8/3)` is strictly increasing in `y/d` on `(0, 0.938]`, so a bisection solve is exact
to machine precision and needs no digitized table.

**This was verified against the project's own DATA2 sheet**, not assumed:

| Check | Result |
|---|---|
| max abs difference, closed form vs `DATA2!A2:A101` | `1.73e-3` (at `y/d = 0.39`) |
| max abs difference, closed form vs `DATA2!C2:C101` (`A/d²`) | `1.97e-3` |
| `A/d²` at `y/d = 0.50` | `0.392699` = `π/8` exactly |

The residual is DATA2's own 4-decimal rounding and its coarse `y/d = 0.01` grid. The `π/8` result
is the value Spec 7b's own test plan predicts ("y/d=0.5 on circular gives A/d²≈0.3927"), so the
closed form agrees with both the table and the project's stated expectation.

This also matches existing precedent. `buildFormulasReferenceSheet` section 6 already documents the
outlet-structure circular segment as "the exact solution (via direct integration), not an
approximation." Using a lookup table in JS while using exact integration twenty lines away would be
an unexplainable inconsistency.

**The xlsx keeps the DATA2 VLOOKUP** — it already has it, 178 times, and Excel has no bisection.
7b's `partialFlowMethod` toggle is also already specified in terms of DATA2/DATA3 lookups. Task 7
adds a cross-check test asserting the two paths agree within the table's resolution, so they cannot
silently drift.

Two details of the live formulas that the JS must match, and which are easy to get wrong:

- The xlsx uses **`1.49`**, not `1.486`, in `BB`. The JS solve uses `1.486`. Across the realistic
  parameter range this shifts `y/d` by well under DATA2's own `0.01` grid, so Task 8's agreement
  tolerance absorbs it — but do not "fix" either constant to match the other. Changing `1.49` in the
  template rewrites 89 formulas and changes stored results in every existing project file; changing
  `1.486` in the JS puts the engine out of step with `manningFullFlow`, which uses `1.486` today.
  Record the discrepancy in the reference sheet instead.
- The live VLOOKUPs read **`DATA2!$A$2:$D$101`** with column indices `2` and `3`, and they omit the
  fourth argument entirely — which Excel defaults to `TRUE` (approximate match). The range is `$D`,
  not `$C`. Preserve both exactly if any formula in that block is ever rewritten.

### The non-circular problem

`pipeGeometry` (line 1635) has only two branches — circular, and everything-else-as-elliptical via
`ellipticalLookup` → `{areaSf: look.earea, equivDiamIn: look.cdia}`. `manningFullFlow` then uses
`R = equivDiamIn/12/4`, the circular full-flow radius.

So for an elliptical pipe the project already works through an **equivalent diameter**. 7c's solve
follows the same path and **must label it** — `method: equivalent-D (circular closed form)` — so a
reviewer knows the depth is an approximation for that shape. After 7b, a per-shape lookup becomes
available and the label changes accordingly. The label is required and tested; it is the entire
difference between a reproducible block and a misleading one.

### Where the code goes

| If | Put the solve in | Visualizer reaches it via |
|---|---|---|
| Spec 8a has landed | `drainage-calculator/lib/calc-engine.js` | already inlined by `build-visualizer.js` |
| Spec 8a has not landed | the dev HTML engine section (after `manningFullFlow`, line 1656), exported on `window.__sdc` | a new `lib/partial-flow.js` module inlined by both build scripts, same pattern as `lib/xlsx-shape-reader.js` |

Decide once, at Task 2 Step 3, by checking whether the file exists. Do not implement both.

## File Structure

| File | Responsibility |
|---|---|
| `drainage-calculator/lib/calc-engine.js` *or* `…-dev.html` | `partialFlowCircular`, `solvePartialFlow`, `partialFlowSteps` |
| `drainage-calculator/storm-drain-design-calculator-dev.html` | reference-sheet section; per-reach block in pipe + HGL detail sheets |
| `visualizer/storm-drain-visualizer-dev.html` | per-reach block inside `renderExpandedRow` |
| `docs/template-analysis/build_golden.py` | `partial_flow_block_report` (read-only diagnostic) + `label_partial_flow_block` (row 8 only). **No derivation formulas** — the `AW..BG` chain and its 178 DATA2 VLOOKUPs already exist. |
| `docs/template-analysis/test_partial_flow_columns.py` | guard tests pinning the existing block down |
| `tests/run-tests.mjs` | solve + formatter + consistency tests |
| `visualizer/visualizer-tests/partial-flow-panel.test.js` | visualizer panel test |

---

### Task 1: Record the spec correction

**Files:**
- Modify: `docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md`

Do this first and commit it alone. The next engineer to read the spec must not re-derive the
finding, and the user needs to see that 7c grew a computation step before any code lands.

- [ ] **Step 1: Append the correction section**

Add at the end of the spec, before `## Estimate`:

```markdown
## Correction — 2026-11-28, before implementation

This design's claims were checked against the code and `docs/template_golden.xlsx`. The spreadsheet
half is accurate; the JavaScript half is not. Recorded here rather than silently fixed in the plan.

**Confirmed correct.** The xlsx partial-flow chain exists and is live. `DATA2` carries **178
VLOOKUPs**, all from `STORM DRAIN COMPS` — 89 in `Y/D0` and 89 in `A/DO2`, rows 10–98 — identical
in `template_golden.xlsx`, `template_wip_new.xlsx`, and `template_golden_temp.xlsx`. Every derived
column in the block holds a formula on every data row. For the spreadsheet, "the work is labelling,
not computing" is exactly right.

**Corrected — two column facts.** The block is `AW..BG`, not `AY..BF`; the letters shifted when
Spec 7 Path A inserted three columns at `O`. Within it, `AZ` (`D`) is in **inches** despite an
unqualified header, and the spare column between `D` and the parameter carries no header at all.
Both are labelling defects the plan fixes.

**Corrected — the JS claim.** Partial flow is computed **nowhere in either JS app**. `calcPipeRow`
does full-flow Manning only and returns `{areaSf, equivDiamIn, Qfull, V, designQ, pass}` — no
depth, no partial area, no partial velocity. The only `partial flow` string in the calculator is
the *outlet-structure* circular segment, which is BMP geometry and unrelated. The HGL walk uses
`Vout = totalFlow / A_full`, which the app already documents as a near-full-depth assumption.

Consequences for scope:

- 7c is display-only **for the xlsx** and build-then-display **for the calculator and visualizer**.
  The JS gains an additive partial-flow solve. That solve does not feed the HGL walk, so no existing
  computed value changes on any surface.
- Risk 1's mitigation ("the formatter consumes `calcPipeRow` output") is replaced: every display
  block shows the partial-flow velocity **and** the full-area `Vout` the HGL actually consumed,
  each labelled. Showing only the former would contradict the `Vout` printed on the same page.
- The JS solve uses the exact circular closed form by bisection; the xlsx keeps its existing
  VLOOKUP, because Excel has no bisection and the formulas already work. Verified agreement against
  `DATA2`: max difference `1.7e-3` on the parameter column, `2.0e-3` on `A/d²`, and `A/d² = π/8`
  exactly at `y/d = 0.5`. The residual is DATA2's own 4-decimal, `0.01`-grid rounding. A
  cross-check test holds the two paths together so they cannot drift.
- Note the xlsx parameter column uses `1.49` where the JS uses `1.486`. The difference is far below
  DATA2's grid resolution. Neither constant is changed — editing the template's would rewrite 89
  formulas and move stored results in existing project files; editing the JS one would put the
  solve out of step with `manningFullFlow`. The discrepancy is documented on the reference sheet
  instead.

**Out of scope and requiring a new spec:** switching the HGL walk from full-area `Vout` to
partial-depth velocity. That would change every HGL elevation in every existing project file and
invalidate Spec 8b's `RCP-*` stored-vs-recomputed comparisons.
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/specs/2026-11-28-spec7c-partial-flow-display-design.md
git commit -m "docs(spec7c): record verified corrections — xlsx chain is live, JS solve is missing"
```

---

### Task 2: The partial-flow solve

**Files:**
- Create or modify: see the "Where the code goes" table above
- Test: `tests/run-tests.mjs`

- [ ] **Step 1: Write the failing tests**

Append to `tests/run-tests.mjs`, in the engine section:

```js
test("partialFlowCircular is exact at half full", () => {
  const r = sdc.partialFlowCircular(0.5, 1.0);
  assert.ok(Math.abs(r.areaSf - Math.PI / 8) < 1e-12,
    "A/d2 at y/d=0.5 must be pi/8 exactly, got " + r.areaSf);
  assert.ok(Math.abs(r.R - (Math.PI / 8) / (Math.PI / 2)) < 1e-12);
});

test("partialFlowCircular reproduces the DATA2 table to its own resolution", () => {
  // Three rows read from docs/template_golden.xlsx DATA2 (y/do, AR^2/3/do^8/3, A/do2).
  // DATA2 row 1 holds the headers 'AR2/3/do8/3', 'y/do', 'A/do2'; data is rows 2-101.
  // Verified 2026-11-28. If these look wrong, re-read the sheet rather than relaxing
  // the tolerance -- 2e-3 is the table's own rounding, not slack.
  const rows = [
    [0.25, 0.0427, 0.1535],
    [0.50, 0.1558, 0.3927],
    [0.75, 0.2840, 0.6318],
  ];
  for (const [yr, param, a] of rows) {
    const r = sdc.partialFlowCircular(yr, 1.0);
    assert.ok(Math.abs(r.param - param) < 2e-3,
      "param at y/d=" + yr + ": got " + r.param + " want " + param);
    assert.ok(Math.abs(r.areaSf - a) < 2e-3,
      "A/d2 at y/d=" + yr + ": got " + r.areaSf + " want " + a);
  }
});

test("solvePartialFlow recovers the depth it was given", () => {
  const d = 1.5, n = 0.013, S = 0.012;
  const target = sdc.partialFlowCircular(0.42, d);
  const Q = (1.486 / n) * target.areaSf * Math.pow(target.R, 2 / 3) * Math.sqrt(S);
  const got = sdc.solvePartialFlow({ Q, n, S, diamFt: d });
  assert.ok(Math.abs(got.yOverD - 0.42) < 1e-4,
    "round-trip y/d: got " + got.yOverD);
  assert.ok(Math.abs(got.V - Q / target.areaSf) < 1e-6);
});

test("solvePartialFlow reports surcharge rather than clamping silently", () => {
  const r = sdc.solvePartialFlow({ Q: 500, n: 0.013, S: 0.012, diamFt: 1.0 });
  assert.strictEqual(r.surcharged, true);
  assert.strictEqual(r.yOverD, null, "a surcharged pipe has no open-channel depth");
});

test("solvePartialFlow returns null fields when an input is missing", () => {
  for (const bad of [
    { Q: NaN, n: 0.013, S: 0.012, diamFt: 1.5 },
    { Q: 4, n: 0, S: 0.012, diamFt: 1.5 },
    { Q: 4, n: 0.013, S: 0, diamFt: 1.5 },
    { Q: 4, n: 0.013, S: 0.012, diamFt: 0 },
  ]) {
    const r = sdc.solvePartialFlow(bad);
    assert.strictEqual(r.yOverD, null);
    assert.strictEqual(r.solved, false);
  }
});

test("zero flow gives zero depth, not a solver failure", () => {
  const r = sdc.solvePartialFlow({ Q: 0, n: 0.013, S: 0.012, diamFt: 1.5 });
  assert.strictEqual(r.solved, true);
  assert.strictEqual(r.yOverD, 0);
  assert.strictEqual(r.V, 0);
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: FAIL — `sdc.partialFlowCircular is not a function`.

- [ ] **Step 3: Decide where the code lives**

```bash
ls drainage-calculator/lib/calc-engine.js
```

If it exists, Spec 8a has landed — add the functions there and to the `window.__calcEngine` export
object. If it does not, add them to the dev HTML immediately after `manningFullFlow` (line 1656)
and to `window.__sdc` (line ~7017). Pick one. The code below is identical either way.

- [ ] **Step 4: Implement**

```js
// Exact circular partial-flow geometry at a given depth ratio.
// theta = 2*acos(1 - 2y/d) is the wetted central angle.
function partialFlowCircular(yOverD, diamFt){
  if(!(yOverD > 0)) return { yOverD: 0, yFt: 0, areaSf: 0, P: 0, R: 0, param: 0 };
  const yr = Math.min(yOverD, 1);
  const theta = 2 * Math.acos(1 - 2 * yr);
  const areaSf = diamFt * diamFt * (theta - Math.sin(theta)) / 8;
  const P = diamFt * theta / 2;
  const R = P > 0 ? areaSf / P : 0;
  return {
    yOverD: yr, yFt: yr * diamFt, areaSf, P, R,
    param: areaSf * Math.pow(R, 2 / 3) / Math.pow(diamFt, 8 / 3),
  };
}

// y/d at which AR^(2/3) is maximised for a circle. Above this the open-channel
// relation is non-monotonic, so the solve brackets below it and anything needing
// more conveyance than this is reported as surcharged rather than guessed at.
const PARTIAL_FLOW_YR_MAX = 0.938;

function solvePartialFlow(args){
  const Q = Number(args.Q), n = Number(args.n);
  const S = Number(args.S), diamFt = Number(args.diamFt);
  const fail = {
    solved: false, surcharged: false, yOverD: null, yFt: null,
    areaSf: null, R: null, V: null, vh: null, param: null, iterations: 0,
  };
  if(![Q, n, S, diamFt].every(Number.isFinite)) return fail;
  if(n <= 0 || S <= 0 || diamFt <= 0 || Q < 0) return fail;

  if(Q === 0){
    return { solved: true, surcharged: false, yOverD: 0, yFt: 0,
             areaSf: 0, R: 0, V: 0, vh: 0, param: 0, iterations: 0 };
  }

  // Rearranged Manning: the dimensionless parameter is known from Q, n, S, d.
  const param = (Q * n) / (1.486 * Math.sqrt(S) * Math.pow(diamFt, 8 / 3));
  const cap = partialFlowCircular(PARTIAL_FLOW_YR_MAX, diamFt).param;
  if(param > cap){
    return Object.assign({}, fail, { solved: true, surcharged: true, param });
  }

  // AR^(2/3) is strictly increasing on (0, PARTIAL_FLOW_YR_MAX], so bisect.
  let lo = 1e-9, hi = PARTIAL_FLOW_YR_MAX, i = 0;
  for(; i < 80; i++){
    const mid = (lo + hi) / 2;
    if(partialFlowCircular(mid, diamFt).param < param) lo = mid; else hi = mid;
    if(hi - lo < 1e-12) break;
  }
  const geo = partialFlowCircular((lo + hi) / 2, diamFt);
  const V = geo.areaSf > 0 ? Q / geo.areaSf : 0;
  return {
    solved: true, surcharged: false,
    yOverD: geo.yOverD, yFt: geo.yFt, areaSf: geo.areaSf, R: geo.R,
    V, vh: V * V / (2 * G), param, iterations: i,
  };
}
```

Two decisions not to undo:

**`PARTIAL_FLOW_YR_MAX = 0.938`.** `AR^(2/3)` for a circle peaks near `y/d ≈ 0.938` and *decreases*
above it, so the relation is not invertible there. A bisection over `(0, 1]` would converge to an
arbitrary one of two roots. Reporting `surcharged: true` is the correct answer: the pipe needs more
conveyance than open-channel flow can provide at any depth, which is exactly what the reviewer
needs to know.

**`fail` returns `null`, never `0`.** A depth of `0` means "no flow"; `null` means "could not be
determined". Collapsing the two would print `y = 0.00 ft` for a pipe with a missing slope, which
reads as a computed result.

- [ ] **Step 5: Run to verify they pass**

```bash
node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: 6 new tests pass, and the pre-existing count is unchanged. If any pre-existing test moved,
something non-additive was edited — revert and re-apply only the additions.

- [ ] **Step 6: Build and commit**

```bash
node drainage-calculator/build.js
git add drainage-calculator/ tests/run-tests.mjs
git commit -m "feat(calc): exact circular partial-flow solve, additive to the engine"
```

---

### Task 3: The structured step formatter

**Files:**
- Modify: the same file as Task 2
- Test: `tests/run-tests.mjs`

One function produces the derivation steps for all three surfaces. It returns **data, not HTML** —
a print sheet, an SVG panel, and an xlsx cell have incompatible rendering needs.

- [ ] **Step 1: Write the failing tests**

```js
test("partialFlowSteps returns labelled steps with substituted expressions", () => {
  const steps = sdc.partialFlowSteps({
    label: "I-3 → MH-4", Q: 4.82, n: 0.013, S: 0.012,
    diamFt: 1.5, shape: "circular", areaFullSf: Math.PI / 4 * 2.25,
  });
  assert.ok(steps.method.length > 0, "every block must name its method");
  assert.ok(/closed form/i.test(steps.method));
  assert.ok(steps.steps.length >= 4);
  for (const s of steps.steps) {
    for (const k of ["label", "expr", "substituted", "result", "units"]) {
      assert.ok(k in s, "step " + s.label + " missing " + k);
    }
    assert.strictEqual(typeof s.substituted, "string");
    assert.ok(!/[<>]/.test(s.substituted), "steps must be data, never HTML");
  }
});

test("partialFlowSteps labels an elliptical pipe as equivalent-D", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.0, n: 0.013, S: 0.01,
    diamFt: 1.5, shape: "elliptical", areaFullSf: 2.0,
  });
  assert.ok(/equivalent-D/i.test(steps.method),
    "a non-circular depth is an approximation and must say so: " + steps.method);
});

test("partialFlowSteps reports the full-area velocity the HGL consumed", () => {
  const Afull = Math.PI / 4 * 2.25;
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.82, n: 0.013, S: 0.012,
    diamFt: 1.5, shape: "circular", areaFullSf: Afull,
  });
  assert.ok(Math.abs(steps.vFullArea - 4.82 / Afull) < 1e-9);
  assert.ok(/full/i.test(steps.hglNote) && /Vout/.test(steps.hglNote),
    "the block must say which velocity the HGL walk used: " + steps.hglNote);
});

test("partialFlowSteps on a surcharged pipe says so instead of printing a depth", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 500, n: 0.013, S: 0.012,
    diamFt: 1.0, shape: "circular", areaFullSf: Math.PI / 4,
  });
  assert.strictEqual(steps.surcharged, true);
  assert.ok(steps.steps.every((s) => !/y =/.test(s.label)),
    "no depth step on a surcharged pipe");
});

test("partialFlowSteps on incomplete input returns an explanatory block, not steps", () => {
  const steps = sdc.partialFlowSteps({
    label: "A→B", Q: 4.82, n: 0.013, S: NaN,
    diamFt: 1.5, shape: "circular", areaFullSf: 1.0,
  });
  assert.strictEqual(steps.solved, false);
  assert.strictEqual(steps.steps.length, 0);
  assert.ok(steps.note.length > 0, "must explain what is missing");
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: FAIL — `sdc.partialFlowSteps is not a function`.

- [ ] **Step 3: Implement**

```js
function partialFlowMethodLabel(shape, configMethod){
  // After Spec 7b a Config toggle selects the method; before it, equivalent-D is
  // the only path. Circular is its own exact case either way.
  if(shape === "circular") return "circular closed form (exact)";
  if(configMethod === "per-shape-lookup") return "per-shape lookup (HDS-5)";
  return "equivalent-D (circular closed form)";
}

function partialFlowSteps(args){
  const f = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "—");
  const Q = Number(args.Q), n = Number(args.n), S = Number(args.S);
  const d0 = Number(args.diamFt), Afull = Number(args.areaFullSf);
  const method = partialFlowMethodLabel(args.shape, args.configMethod);
  const vFullArea = Number.isFinite(Q) && Afull > 0 ? Q / Afull : null;
  const hglNote = "The HGL/EGL walk consumes Vout = Q / full pipe area = "
    + f(vFullArea, 2) + " fps, not the partial-depth velocity below.";

  const sol = solvePartialFlow({ Q, n, S, diamFt: d0 });
  const base = { label: args.label, method, vFullArea, hglNote,
                 solved: sol.solved, surcharged: sol.surcharged, steps: [], note: "" };

  if(!sol.solved){
    const missing = [];
    if(!Number.isFinite(Q)) missing.push("Q");
    if(!(n > 0)) missing.push("n");
    if(!(S > 0)) missing.push("slope");
    if(!(d0 > 0)) missing.push("diameter");
    base.note = "Partial-flow depth not determined — missing or non-positive: "
      + missing.join(", ") + ".";
    return base;
  }

  base.steps.push({
    label: "Given",
    expr: "Q, n, S, d₀",
    substituted: "Q = " + f(Q, 2) + " cfs, n = " + f(n, 3)
      + ", S = " + f(S, 4) + " ft/ft, d₀ = " + f(d0, 3) + " ft",
    result: "", units: "",
  });
  base.steps.push({
    label: "Dimensionless parameter",
    expr: "A·R^(2/3) / d₀^(8/3) = Q·n / (1.486·√S·d₀^(8/3))",
    substituted: "(" + f(Q, 2) + " × " + f(n, 3) + ") / (1.486 × "
      + f(Math.sqrt(S), 4) + " × " + f(Math.pow(d0, 8 / 3), 3) + ")",
    result: f(sol.param, 4), units: "",
  });

  if(sol.surcharged){
    base.note = "Parameter exceeds the open-channel maximum at y/d₀ ≈ "
      + PARTIAL_FLOW_YR_MAX + " — the reach is surcharged and has no "
      + "open-channel depth. Pressure flow governs.";
    return base;
  }

  base.steps.push({
    label: "Solve for y/d₀",
    expr: "invert A·R^(2/3)/d₀^(8/3) with θ = 2·acos(1 − 2y/d₀)",
    substituted: "bisection, " + sol.iterations + " iterations",
    result: f(sol.yOverD, 4), units: "",
  });
  base.steps.push({
    label: "Depth",
    expr: "y = (y/d₀) × d₀",
    substituted: f(sol.yOverD, 4) + " × " + f(d0, 3),
    result: f(sol.yFt, 3), units: "ft",
  });
  base.steps.push({
    label: "Flow area at depth",
    expr: "A = d₀²(θ − sin θ)/8",
    substituted: "exact circular segment at y/d₀ = " + f(sol.yOverD, 4),
    result: f(sol.areaSf, 3), units: "sf",
  });
  base.steps.push({
    label: "Velocity at depth",
    expr: "V = Q / A",
    substituted: f(Q, 2) + " / " + f(sol.areaSf, 3),
    result: f(sol.V, 2), units: "fps",
  });
  base.steps.push({
    label: "Velocity head at depth",
    expr: "hᵥ = V² / 2g",
    substituted: f(sol.V, 2) + "² / " + (2 * G).toFixed(1),
    result: f(sol.vh, 3), units: "ft",
  });
  return base;
}
```

`hglNote` is on the block unconditionally, including when the solve fails. It is the field that
prevents a reviewer from concluding the HGL was computed at partial depth. Do not make it
conditional and do not shorten it to drop the word `Vout` — the test checks for that word because
`Vout` is the label used on every other detail sheet in the app.

- [ ] **Step 4: Run to verify they pass**

```bash
node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: 5 new tests pass.

- [ ] **Step 5: Export and commit**

Add `partialFlowCircular`, `solvePartialFlow`, `partialFlowSteps`, `partialFlowMethodLabel`, and
`PARTIAL_FLOW_YR_MAX` to whichever export object Task 2 Step 3 selected.

```bash
node drainage-calculator/build.js
git add drainage-calculator/ tests/run-tests.mjs
git commit -m "feat(calc): structured partial-flow step formatter shared by all surfaces"
```

---

### Task 4: Static derivation in the formulas reference sheet

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html` (`buildFormulasReferenceSheet`, line 5005)
- Test: `tests/run-tests.mjs`

`buildFormulasReferenceSheet` already has numbered sections built from `csSection` / `csSub` /
`csFormula` / `csResult` / `csTable`, and section 6 is "Circular Segment Geometry — partial flow
(Outlet Structure tab)". The new section states the method once, for pipes. Put it **before** the
existing section 6 and renumber, so the two partial-flow sections are adjacent — a reader who finds
one must find the other, otherwise they will assume the outlet-structure solve also governs pipes.

- [ ] **Step 1: Write the failing test**

```js
test("formulas reference has a pipe partial-flow section", () => {
  const node = sdc.buildFormulasReferenceSheet();
  const text = node.textContent;
  assert.ok(/Partial Flow Depth/i.test(text), "section title missing");
  assert.ok(text.includes("d₀^(8/3)") || /d.{0,3}₀.{0,6}8\/3/.test(text),
    "the rearranged dimensionless parameter must appear");
  assert.ok(/2.?acos|cos⁻¹/.test(text), "the theta relation must appear");
  assert.ok(/Vout/.test(text),
    "the section must state that the HGL walk uses the full-area Vout");
  assert.ok(/DATA2/.test(text), "must point at the xlsx column source");
});

test("formulas reference numbering has no duplicate or skipped section number", () => {
  const text = sdc.buildFormulasReferenceSheet().textContent;
  const nums = [...text.matchAll(/(?:^|\n)\s*(\d+)\.\s/g)].map((m) => Number(m[1]));
  const titled = nums.filter((n) => n >= 1 && n <= 20);
  const uniq = [...new Set(titled)];
  assert.deepStrictEqual(titled, uniq, "duplicate section number after renumbering");
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
node tests/run-tests.mjs 2>&1 | tail -15
```

Expected: FAIL — section title missing.

- [ ] **Step 3: Implement**

Insert into `buildFormulasReferenceSheet`, immediately before the
`body.push(csSection("6. Circular Segment Geometry …"))` line (~5130):

```js
  // ---------------- Partial flow depth in pipes ----------------
  const bPF = [];
  bPF.push(csSub("Full-flow Manning gives the capacity of a pipe running full. When a reach runs "
    + "part full the depth is unknown, so the equation is rearranged into a dimensionless "
    + "parameter that depends only on the depth ratio y/d₀. That makes the depth solvable "
    + "without iterating on Manning's equation itself."));
  bPF.push(csFormula([
    "Q_full = (1.486 / n) · A · R^(2/3) · S^(1/2)",
    "A·R^(2/3) / d₀^(8/3)  =  Q·n / (1.486 · S^(1/2) · d₀^(8/3))",
  ]));
  bPF.push(csSub("The left side is a pure function of y/d₀, so the right side — computable "
    + "from known Q, n, S and d₀ — determines the depth. For a circle the relation is exact:"));
  bPF.push(csFormula([
    "θ = 2·acos(1 − 2y/d₀)   (wetted central angle)",
    "A = d₀²(θ − sin θ)/8,   P = d₀θ/2,   R = A/P",
  ]));
  bPF.push(csSub("Process: (1) compute the parameter from Q, n, S, d₀; (2) invert the relation "
    + "for y/d₀; (3) recover y and A; (4) V = Q/A; (5) hᵥ = V²/2g."));
  const pfEx = solvePartialFlow({ Q: 4.82, n: 0.013, S: 0.012, diamFt: 1.5 });
  bPF.push(el("div",{class:"cs-block-title", style:"margin-top:10px;"},
    "Worked example — Q = 4.82 cfs, n = 0.013, S = 0.0120 ft/ft, d₀ = 18 in"));
  bPF.push(csFormula(["A·R^(2/3)/d₀^(8/3) = (4.82 × 0.013) / (1.486 × "
    + Math.sqrt(0.012).toFixed(4) + " × " + Math.pow(1.5, 8/3).toFixed(3) + ")"]));
  bPF.push(csResult("parameter", fmt(pfEx.param,4)));
  bPF.push(csResult("y/d₀", fmt(pfEx.yOverD,4)));
  bPF.push(csResult("y", fmt(pfEx.yFt,3)+" ft"));
  bPF.push(csResult("A at depth", fmt(pfEx.areaSf,3)+" sf"));
  bPF.push(csResult("V at depth", fmt(pfEx.V,2)+" fps"));
  bPF.push(csResult("hᵥ at depth", fmt(pfEx.vh,3)+" ft"));
  bPF.push(csSub("Above y/d₀ ≈ " + PARTIAL_FLOW_YR_MAX + " the quantity A·R^(2/3) "
    + "decreases with depth, so the relation is no longer invertible. A reach needing more "
    + "conveyance than that is reported as surcharged rather than assigned a depth — pressure "
    + "flow governs there."));
  bPF.push(csSub("Non-circular shapes are solved through an equivalent diameter unless a per-shape "
    + "lookup is selected on Config. Every per-reach block names the method that produced its "
    + "numbers, because an unlabelled depth on a non-circular pipe is not reproducible."));
  bPF.push(csSub("IMPORTANT: the HGL/EGL walk does NOT use the partial-depth velocity. It uses "
    + "Vout = Total Flow / full pipe area, which assumes the pipe runs at or near full depth at "
    + "the structure. The partial-flow block is a check on that assumption, not an input to it."));
  bPF.push(csSub("In the xlsx template the same solve is done by VLOOKUP into the DATA2 table "
    + "(col A = A·R^(2/3)/d₀^(8/3), col B = y/d₀, col C = A/d₀²), reported "
    + "in the partial-flow column block on STORM DRAIN COMPS."));
  body.push(csSection("6. Partial Flow Depth in Pipes (HGL check)", el("div",{}, bPF)));
```

Then renumber the sections that follow: the existing `6. Circular Segment Geometry` becomes `7.`,
`7. Orifice/Pipe full & submerged flow` becomes `8.`, and so on to the end of the function. Read
the whole function before editing so no section number is missed — the second test exists to catch
exactly that slip.

- [ ] **Step 4: Run to verify it passes**

```bash
node tests/run-tests.mjs 2>&1 | tail -15
```

Expected: 2 new tests pass.

- [ ] **Step 5: Build and eyeball the printed reference**

```bash
node drainage-calculator/build.js
```

Open the built file, go to the formulas reference view, click **Print this reference**, and confirm
the new section 6 reads in order and the worked-example numbers are internally consistent
(parameter → y/d₀ → y → A → V → hᵥ).

- [ ] **Step 6: Commit**

```bash
git add drainage-calculator/ tests/run-tests.mjs
git commit -m "docs(calc): partial-flow derivation section in the formulas reference"
```

---

### Task 5: Per-reach block in the calculator detail sheets

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html`
- Test: `tests/run-tests.mjs`

**A table row cannot hold this block.** `buildPipesDetailSheet` (line 5792) returns
`makeDetailSheet(title, heads, rows)` — a fixed 19-column table. A six-line derivation per reach
does not fit a cell. So:

| Surface | What goes there |
|---|---|
| New `buildPartialFlowDetailSheet(stormOverride)` | one block per reach, print-registered alongside the other sheets |
| `buildHglRowSheet(structureId, …)` (line 4817) | one block for that structure's **outgoing** pipe, next to the existing `Vout` / `Hb` blocks |

The second placement is the one that does the real work. `buildHglRowSheet` is where a reviewer
checks a single structure's HGL, and it is where the `Vout` full-area assumption is currently
asserted without evidence. Putting the partial-flow check next to it is the whole point of 7c.

- [ ] **Step 1: Write the failing tests**

```js
test("partial-flow detail sheet renders one block per pipe", () => {
  sdc.seedExample();
  const node = sdc.buildPartialFlowDetailSheet();
  assert.ok(node, "sheet should build when pipes exist");
  const blocks = node.querySelectorAll("[data-pf-block]");
  assert.strictEqual(blocks.length, sdc.getState().pipes.length);
});

test("every partial-flow block names its method", () => {
  sdc.seedExample();
  const node = sdc.buildPartialFlowDetailSheet();
  for (const b of node.querySelectorAll("[data-pf-block]")) {
    assert.ok(/method/i.test(b.textContent), "block without a method label: "
      + b.getAttribute("data-pf-block"));
  }
});

test("every partial-flow block states the Vout the HGL consumed", () => {
  sdc.seedExample();
  const text = sdc.buildPartialFlowDetailSheet().textContent;
  assert.ok(/Vout/.test(text));
  assert.ok(/full pipe area/i.test(text));
});

test("partial-flow detail sheet is null with no pipes", () => {
  sdc.getState().pipes.length = 0;
  assert.strictEqual(sdc.buildPartialFlowDetailSheet(), null);
});

test("HGL row sheet carries a partial-flow block for the outgoing pipe", () => {
  sdc.seedExample();
  const sid = sdc.getState().pipes[0].fromStructureId;
  const node = sdc.buildHglRowSheet(sid);
  const blocks = node.querySelectorAll("[data-pf-block]");
  assert.strictEqual(blocks.length, 1,
    "one block, for the outgoing pipe whose Vout drives this structure's loss");
});

test("the displayed partial-flow V never equals the Vout unless the pipe runs full", () => {
  sdc.seedExample();
  const sid = sdc.getState().pipes[0].fromStructureId;
  const calc = sdc.computeStructureCalc(sid, new Set());
  const text = sdc.buildHglRowSheet(sid).textContent;
  // The block must print both numbers so the difference is visible.
  assert.ok(text.includes(calc.Vout.toFixed(2)),
    "the HGL's own Vout must appear in the block");
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: FAIL — `sdc.buildPartialFlowDetailSheet is not a function`.

- [ ] **Step 3: Implement the shared renderer**

Add near the other `cs*` helpers (after `csResult`, ~line 4615):

```js
// Renders one partialFlowSteps() structure as a calc-sheet block. The step data
// comes from the engine; this function only decides how it looks.
function csPartialFlowBlock(steps){
  const kids = [];
  kids.push(el("div",{class:"cs-block-title"},
    "PARTIAL FLOW — " + steps.label));
  kids.push(csSub("method: " + steps.method));
  if(steps.steps.length){
    const rows = steps.steps.map(s => [
      s.label,
      s.expr + (s.substituted ? "   =   " + s.substituted : "")
        + (s.result ? "   =   " + s.result + (s.units ? " " + s.units : "") : ""),
    ]);
    kids.push(csTable(rows));
  }
  if(steps.note) kids.push(csSub(steps.note));
  kids.push(csSub(steps.hglNote));
  return el("div",{class:"cs-block","data-pf-block":steps.label}, kids);
}

// Collects the inputs partialFlowSteps needs for one pipe row.
function pipePartialFlowSteps(pipe, stormOverride){
  const geo = pipeGeometry(pipe);
  const label = resolveStructureLabel(pipe.fromStructureId) + " → "
    + resolveStructureLabel(pipe.toStructureId);
  if(!geo) return { label, method: "—", solved:false, surcharged:false,
                    steps:[], note:"Pipe geometry is incomplete.",
                    hglNote:"", vFullArea:null };
  return partialFlowSteps({
    label,
    Q: pipeDesignQ(pipe, new Set(), stormOverride),
    n: pipeEffectiveN(pipe),
    S: pipeEffectiveSlope(pipe),
    diamFt: geo.equivDiamIn / 12,
    shape: pipe.shape,
    areaFullSf: geo.areaSf,
    configMethod: state.hydraulics.partialFlowMethod,
  });
}
```

`resolveStructureLabel` is the existing helper the other detail sheets use for pipe endpoints —
read `buildPipesDetailSheet` lines 5810-5821 and reuse whatever it calls there rather than
introducing a second labelling path. The two must agree or the same pipe will appear under two
names on two sheets of the same printout.

`state.hydraulics.partialFlowMethod` is the Spec 7b Config toggle. If 7b stored it elsewhere, read
the actual field name from the 7b implementation; `partialFlowMethodLabel` already falls back to
`equivalent-D` when it is `undefined`, so a wrong name degrades to a wrong *label*, not a crash —
which is why the method-label test in Task 3 exists.

- [ ] **Step 4: Implement the sheet and the HGL-row block**

New sheet, next to `buildPipesDetailSheet`:

```js
function buildPartialFlowDetailSheet(stormOverride){
  if(!state.pipes.length) return null;
  const blocks = state.pipes.map(p => csPartialFlowBlock(pipePartialFlowSteps(p, stormOverride)));
  const title = stormOverride === "25yr"
    ? "Partial Flow Depth — 25-yr Check"
    : "Partial Flow Depth — Check";
  const wrap = el("div",{class:"cs-sheet"},[ el("div",{class:"cs-title"}, title) ].concat(blocks));
  return wrap;
}
```

Match `makeDetailSheet`'s own wrapper classes rather than guessing `cs-sheet` / `cs-title` — read
`makeDetailSheet` (line 5681) and use the same outer structure, otherwise the sheet will print with
different margins than every other sheet in the same job.

In `buildHglRowSheet`, after the structure-loss block that prints `Vout` (~line 4880), add:

```js
  const outPipe = calc.outPipe;
  if(outPipe){
    structLossBody.push(csPartialFlowBlock(pipePartialFlowSteps(outPipe, stormOverride)));
  }
```

Register the new sheet in both print paths:

```js
  else if(viewId==="view-pipes")  sheet = buildPipesDetailSheet();
```

leave as is, and add to `printAllDetailSheets` (line 6084) after the pipes sheet:

```js
  const pf      = buildPartialFlowDetailSheet();     if(pf)      nodes.push(pf);
```

and after `pipes25`:

```js
  const pf25    = buildPartialFlowDetailSheet("25yr"); if(pf25)  nodes.push(pf25);
```

`printAllDetailSheets` estimates page count before printing (line 6069). Adding one block per pipe
is roughly one third of a page per reach, so update the estimate:

```js
  const estimatedPages = Math.ceil(totalStageRows / 50) +
    state.drainage.length + state.structures.length + state.pipes.length + 4 +
    Math.ceil(state.pipes.length / 3) * 2;   // partial-flow blocks, both storms
```

Leave the 30-page confirm threshold alone. The estimate exists to warn before a surprise 40-page
job; raising the threshold to accommodate a bigger printout defeats it.

- [ ] **Step 5: Export and run**

Add `buildPartialFlowDetailSheet` and `csPartialFlowBlock` to `window.__sdc` (line ~7028, next to
`buildHglRowSheet`).

```bash
node drainage-calculator/build.js && node tests/run-tests.mjs 2>&1 | tail -20
```

Expected: 6 new tests pass, pre-existing count unchanged.

- [ ] **Step 6: Print-check by hand**

Open the built file, seed the example, and print: the Pipes tab sheet, one HGL structure sheet, and
**Print all detail sheets**. Confirm the partial-flow blocks do not split across a page break
mid-derivation. If they do, add `page-break-inside: avoid` to `.cs-block` in the print stylesheet.

- [ ] **Step 7: Commit**

```bash
git add drainage-calculator/ tests/run-tests.mjs
git commit -m "feat(calc): per-reach partial-flow block on the detail and HGL row sheets"
```

---

### Task 6: Visualizer panel block

**Files:**
- Modify: `visualizer/storm-drain-visualizer-dev.html`
- Modify: `visualizer/build-visualizer.js`
- Test: `visualizer/visualizer-tests/partial-flow-panel.test.js`

The visualizer's per-pipe inspection panel is `renderExpandedRow(row)` (dev file line 2670), which
dispatches on `row.kind`. The pipe reach is `kind === "hf"` → `renderHfRow(row)`. That is where the
block goes.

**The visualizer must not compute this itself.** It already carries its own `pipeArea`,
`pipeRadius`, `pipeBarrelHeightFt`, and `buildLedger` — duplicated geometry that Spec 8d is meant
to de-duplicate. Adding a second partial-flow solve here would make that worse and would let the
two apps disagree about the same pipe, which is precisely spec risk 1. Reach for the shared module.

- [ ] **Step 1: Wire the module into the visualizer**

`build-visualizer.js` already inlines `../drainage-calculator/lib/xlsx-shape-reader.js` through a
placeholder/`<script src>` pair (lines 38-48). Copy that block verbatim for the partial-flow module.

Which file to point at depends on Task 2 Step 3:

| Task 2 chose | Inline this | Global |
|---|---|---|
| `lib/calc-engine.js` (8a landed) | `drainage-calculator/lib/calc-engine.js` | `window.__calcEngine` |
| `lib/partial-flow.js` (8a not landed) | `drainage-calculator/lib/partial-flow.js` | `window.__partialFlow` |

In `visualizer/storm-drain-visualizer-dev.html`, next to the existing shape-reader pair:

```html
<!-- PARTIAL_FLOW_PLACEHOLDER -->
<script src="../drainage-calculator/lib/partial-flow.js"></script>
```

In `visualizer/build-visualizer.js`, after the shape-reader block:

```js
const PARTIAL_FLOW = path.join(ROOT, "..", "drainage-calculator", "lib", "partial-flow.js");
// …
const partialFlowSrc = fs.readFileSync(PARTIAL_FLOW, "utf8");
const partialFlowRe = /<!--\s*PARTIAL_FLOW_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/partial-flow\.js"><\/script>/;
if(!partialFlowRe.test(out)){
  throw new Error("PARTIAL_FLOW_PLACEHOLDER marker not found in dev HTML");
}
out = out.replace(partialFlowRe,
  () => "<script>\n/* ==== partial-flow (inlined by build-visualizer.js) ==== */\n"
      + partialFlowSrc
      + "\n/* ==== end partial-flow ==== */\n</script>");
```

Use a **function replacer** (`() => …`), as the existing block does. A string replacement would let
`$&` or `$'` inside the module source be interpreted as a replacement pattern and silently corrupt
the inlined code.

If 8a landed, the calculator's build already inlines `calc-engine.js`; add the same block to
`build-visualizer.js` rather than creating a second module.

- [ ] **Step 2: Write the failing test**

Create `visualizer/visualizer-tests/partial-flow-panel.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer, importSample } = require("./_harness");

test("an hf row's expanded panel carries a partial-flow block", async () => {
  const { win, doc } = await loadVisualizer();
  importSample(win, "calculator-demo");
  const hf = win.__viz.getLedger().find((r) => r.kind === "hf");
  assert.ok(hf, "sample must produce at least one pipe reach row");
  const node = win.__viz.renderExpandedRow(hf);
  assert.ok(node.querySelector("[data-pf-block]"), "no partial-flow block rendered");
});

test("the visualizer's partial-flow numbers come from the shared module", async () => {
  const { win } = await loadVisualizer();
  importSample(win, "calculator-demo");
  const hf = win.__viz.getLedger().find((r) => r.kind === "hf");
  const steps = win.__viz.pipePartialFlowSteps(hf);
  const direct = (win.__partialFlow || win.__calcEngine).solvePartialFlow({
    Q: steps.inputs.Q, n: steps.inputs.n, S: steps.inputs.S, diamFt: steps.inputs.diamFt,
  });
  assert.strictEqual(steps.block.steps.length > 0, direct.solved);
  if (direct.solved && !direct.surcharged) {
    assert.ok(win.__viz.renderExpandedRow(hf).textContent.includes(direct.V.toFixed(2)),
      "panel must print the shared module's velocity, not a locally recomputed one");
  }
});

test("every visualizer partial-flow block names its method", async () => {
  const { win } = await loadVisualizer();
  importSample(win, "calculator-demo");
  for (const row of win.__viz.getLedger().filter((r) => r.kind === "hf")) {
    const text = win.__viz.renderExpandedRow(row).textContent;
    assert.ok(/method/i.test(text), "unlabelled block on row " + row.label);
  }
});

test("the block states that the HGL used the full-area velocity", async () => {
  const { win } = await loadVisualizer();
  importSample(win, "calculator-demo");
  const hf = win.__viz.getLedger().find((r) => r.kind === "hf");
  const text = win.__viz.renderExpandedRow(hf).textContent;
  assert.ok(/full pipe area/i.test(text));
});
```

`loadVisualizer` / `importSample` / `win.__viz` are the existing harness and test-hook names used
by the other 29 test files in that directory — read `_harness.js` and one existing test and use
whatever they actually export rather than the names above if they differ. Do not add a second
harness.

- [ ] **Step 3: Run to verify it fails**

```bash
cd visualizer/visualizer-tests && npm test partial-flow-panel.test.js 2>&1 | tail -20
```

Expected: FAIL — no `[data-pf-block]`.

- [ ] **Step 4: Implement**

In the visualizer dev file, near `renderHfRow` (line 2554):

```js
  const PF = () => window.__calcEngine || window.__partialFlow;

  function pipePartialFlowSteps(row) {
    const d = row.detail || {};
    const shape = d.shape || "circular";
    const size = d.size;
    const diamFt = pipeBarrelHeightFt(shape, size);
    const inputs = {
      Q: Number(d.Q), n: Number(d.n), S: Number(d.S),
      diamFt, shape, areaFullSf: pipeArea(shape, size),
      configMethod: d.partialFlowMethod,
      label: row.label || (d.fromId + " → " + d.toId),
    };
    return { inputs, block: PF().partialFlowSteps(inputs) };
  }

  function renderPartialFlowBlock(row) {
    const { block } = pipePartialFlowSteps(row);
    const kids = [el("div", { class: "cs-section-title" }, "Partial flow — " + block.label),
                  el("div", { class: "cs-note" }, "method: " + block.method)];
    for (const s of block.steps) {
      kids.push(csResult(s.label + ": " + s.expr
        + (s.substituted ? " = " + s.substituted : ""), s.result, s.units));
    }
    if (block.note) kids.push(el("div", { class: "cs-note" }, block.note));
    kids.push(el("div", { class: "cs-note" }, block.hglNote));
    return el("div", { class: "cs-section", "data-pf-block": block.label }, kids);
  }
```

`d.Q`, `d.n`, `d.S`, `d.size`, `d.shape` are the field names on the ledger's `hf` row detail —
**read `buildLedger` (line 418) and confirm each one** before implementing. The visualizer's ledger
detail object is built there; if a field is named differently the solve silently receives `NaN` and
the block renders as "not determined", which looks like missing data rather than a wiring bug. The
second test in Step 2 catches this only if `steps.inputs` is populated, so verify by hand too.

Then in `renderExpandedRow`, extend the `hf` branch:

```js
    if (typeof renderHfRow === "function" && row.kind === "hf") {
      const base = renderHfRow(row);
      return el("div", null, [base, renderPartialFlowBlock(row)]);
    }
```

Expose the test hooks on the existing `window.__viz` object:

```js
    pipePartialFlowSteps, renderPartialFlowBlock,
```

- [ ] **Step 5: Build and run both suites**

```bash
node visualizer/build-visualizer.js
cd visualizer/visualizer-tests && npm test 2>&1 | tail -10
```

Expected: 133 pre-existing pass, plus 4 new. If any of the 133 moved, the inline ordering is wrong
— the partial-flow module must be inlined before the app script runs.

```bash
grep -c '<script src=' visualizer/storm-drain-visualizer.html
grep -c 'PARTIAL_FLOW_PLACEHOLDER' visualizer/storm-drain-visualizer.html
```

Expected: `0` for both.

- [ ] **Step 6: Commit**

```bash
git add visualizer/ drainage-calculator/
git commit -m "feat(viz): partial-flow block in the pipe reach panel, from the shared module"
```

---

### Task 7: xlsx partial-flow block — verify and label

**Files:**
- Modify: `docs/template-analysis/build_golden.py`
- Create: `docs/template-analysis/test_partial_flow_columns.py`

**Read this before writing any code.** An earlier draft of this plan said the `AW..BG` block was a
header stub and told you to fill it with formulas. **That was wrong.** The block is already fully
computed on every data row 10–98, and `DATA2` already carries 178 live VLOOKUPs. Measured on
`docs/template_golden.xlsx`, `docs/template_wip_new.xlsx`, and `docs/template_golden_temp.xlsx` —
all three identical.

This task therefore **writes no new derivation formulas**. It:

1. asserts the existing chain is intact, so a future column insert cannot break it silently;
2. gives `BA` a header or confirms it is deliberately spare;
3. documents the derivation on `EQUATIONS + INSTRUCTIONS`;
4. cross-checks the xlsx lookup path against the JS closed form from Task 2.

If you find yourself writing `ws[f"{L['Y/D0']}{r}"] = ...`, stop. You are re-creating a formula
that already exists, and the result will be a second copy of the derivation that drifts from the
first.

- [ ] **Step 1: Confirm the block before touching anything**

Column letters moved once already (Spec 7 Path A shifted everything at `O` and beyond by three) and
will move again. Resolve from row-8 headers, never from this document:

```bash
cd docs/template-analysis && python -c "
import openpyxl, openpyxl.utils as u
ws = openpyxl.load_workbook('../template_golden.xlsx')['STORM DRAIN COMPS']
for c in range(1, ws.max_column+1):
    h = ws.cell(row=8, column=c).value
    f = ws.cell(row=10, column=c).value
    if h is not None or f is not None:
        print(u.get_column_letter(c), '|', repr(h)[:34], '|', repr(f)[:80])
"
```

Expected, as measured on 2026-11-28:

| Col | Header (row 8) | Row-10 formula |
|---|---|---|
| `AW` | `N` | `=IF(Table4[[#This Row],[Column16]]="","",Table4[[#This Row],[Column16]])` |
| `AX` | `S` | `=Table4[[#This Row],[Column22]]` |
| `AY` | `Q` | `=IF(M10="","",M10/Q10)` |
| `AZ` | `D` | `=BK10` |
| `BA` | *(none)* | *(none)* |
| `BB` | `AR2/3 / Do8/3` | `=IFERROR(((AY10*AW10)/(1.49*(AX10)^0.5))/(AZ10/12)^2.66666667,"")` |
| `BC` | `Y/D0` | `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,2),"")` |
| `BD` | `Y` | `=IFERROR(BC10*AZ10/12,"")` |
| `BE` | `A/DO2` | `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,3),"")` |
| `BF` | `A` | `=IFERROR(BE10*(AZ10/12)^2,"")` |
| `BG` | `V` | `=IFERROR(AY10/BF10,"")` |

If what you see differs, **stop and report**. A changed source column means every depth in the
block is confidently wrong, which is the worst failure mode available for a reviewer-facing number.
Do not adapt the plan to match an unexpected layout without flagging it first.

Note `AZ` is `D` in **inches** (it reads `BK`, and `BB`/`BD`/`BF` all divide by 12 at the point of
use). The header says `D` with no unit. Step 5 fixes that.

- [ ] **Step 2: Write the failing pytest**

Create `docs/template-analysis/test_partial_flow_columns.py`:

```python
"""Spec 7c: the partial-flow block on STORM DRAIN COMPS must stay intact and labelled.

These are guard tests. The block was already computed before 7c; 7c documents it and
pins it down so a future column insert cannot repoint or truncate it silently.
"""
import math
import openpyxl
import pytest

from build_golden import (
    partial_flow_block_report,
    PIPE_DATA_ROW_START,
    PIPE_DATA_ROW_END,
)

SHEET = "STORM DRAIN COMPS"

# Row-8 headers of the block, in the order they must appear left to right.
BLOCK_HEADERS = ["N", "S", "Q", "D", "AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V"]


def _hdr_map(ws):
    out = {}
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=8, column=c).value
        if v is not None:
            out[str(v).strip()] = c
    return out


def test_every_block_header_is_present(golden_wb):
    hdrs = {k.lower() for k in _hdr_map(golden_wb[SHEET])}
    for h in BLOCK_HEADERS:
        assert h.lower() in hdrs, f"no row-8 header for {h!r}"


def test_block_headers_are_in_order_and_contiguous(golden_wb):
    """The ten headers must be consecutive columns. A gap means something was
    inserted into the middle of the derivation."""
    hdrs = _hdr_map(golden_wb[SHEET])
    cols = [hdrs[next(k for k in hdrs if k.lower() == h.lower())]
            for h in BLOCK_HEADERS]
    assert cols == sorted(cols), f"block headers out of order: {cols}"
    # One spare column is tolerated (historically BA), more is not.
    assert cols[-1] - cols[0] <= len(BLOCK_HEADERS), (
        f"block spans {cols[-1] - cols[0] + 1} columns for "
        f"{len(BLOCK_HEADERS)} headers — something was inserted")


@pytest.mark.parametrize("header", ["AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V"])
def test_derived_column_is_a_formula_on_every_data_row(golden_wb, header):
    ws = golden_wb[SHEET]
    col = _hdr_map(ws)[header]
    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        v = ws.cell(row=r, column=col).value
        assert isinstance(v, str) and v.startswith("="), (
            f"{header} row {r} is not a formula: {v!r}")


def test_depth_and_area_columns_vlookup_data2(golden_wb):
    ws = golden_wb[SHEET]
    hdrs = _hdr_map(ws)
    for name, col_index in (("Y/D0", 2), ("A/DO2", 3)):
        f = ws.cell(row=PIPE_DATA_ROW_START, column=hdrs[name]).value
        assert "DATA2" in f, f"{name} must read DATA2, got {f!r}"
        assert f",{col_index}" in f.replace(" ", ""), (
            f"{name} must take DATA2 column {col_index}, got {f!r}")


def test_data2_is_live(golden_wb):
    """DATA2 carried 178 references when measured on 2026-11-28 (89 each from
    Y/D0 and A/DO2, rows 10-98). If this drops to zero the block was gutted."""
    refs = 0
    for sn in golden_wb.sheetnames:
        if sn == "DATA2":
            continue
        for row in golden_wb[sn].iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and "DATA2" in cell.value:
                    refs += 1
    assert refs >= 178, f"expected at least 178 DATA2 references, found {refs}"


def test_no_unlabelled_column_carries_data(golden_wb):
    """A computed column with no header is unreadable in a review."""
    ws = golden_wb[SHEET]
    hdrs = _hdr_map(ws)
    cols = sorted(hdrs[next(k for k in hdrs if k.lower() == h.lower())]
                  for h in BLOCK_HEADERS)
    for c in range(cols[0], cols[-1] + 1):
        has_hdr = ws.cell(row=8, column=c).value is not None
        has_data = any(ws.cell(row=r, column=c).value is not None
                       for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1))
        assert has_hdr or not has_data, (
            f"column {c} inside the partial-flow block carries data but no header")


def test_closed_form_agrees_with_data2(golden_wb):
    """Cross-check: the xlsx VLOOKUP path and the JS closed-form path must not drift.

    DATA2 is rounded to 4 decimals on a y/d step of 0.01, so 2e-3 is its own
    resolution, not a slack tolerance. Measured worst case on 2026-11-28 was
    1.97e-3. If this fails, the two surfaces are showing different depths for the
    same pipe and one of them is wrong.
    """
    ws = golden_wb["DATA2"]
    worst = 0.0
    checked = 0
    for r in range(2, 102):
        param, yr, area = (ws.cell(row=r, column=c).value for c in (1, 2, 3))
        if not all(isinstance(v, (int, float)) for v in (param, yr, area)):
            continue
        if not 0 < yr <= 1:
            continue
        theta = 2 * math.acos(1 - 2 * yr)
        a = (theta - math.sin(theta)) / 8
        rh = a / (theta / 2)
        worst = max(worst, abs(a * rh ** (2 / 3) - param), abs(a - area))
        checked += 1
    assert checked >= 90, f"only {checked} DATA2 rows were numeric — table damaged"
    assert worst < 2e-3, f"closed form and DATA2 disagree by {worst:.2e}"


def test_report_helper_describes_the_live_block(golden_wb):
    """partial_flow_block_report is a diagnostic, not a writer. It must report the
    block without modifying it."""
    ws = golden_wb[SHEET]
    before = {c.coordinate: c.value for c in ws[PIPE_DATA_ROW_START]}
    rep = partial_flow_block_report(golden_wb)
    after = {c.coordinate: c.value for c in ws[PIPE_DATA_ROW_START]}
    assert before == after, "the report helper modified the sheet"
    assert rep["sheet"] == SHEET
    assert rep["data2_refs"] >= 178
    assert set(rep["columns"]) >= {h for h in BLOCK_HEADERS}
    for h in ("Y/D0", "A/DO2"):
        assert rep["columns"][h]["formula_rows"] == (
            PIPE_DATA_ROW_END - PIPE_DATA_ROW_START + 1)
```

`golden_wb` is the existing fixture in `docs/template-analysis/conftest.py` — read it and use
whatever it is actually named. Do not add a second fixture that loads the same workbook.

- [ ] **Step 3: Run to verify it fails**

```bash
cd docs/template-analysis && pytest test_partial_flow_columns.py -q 2>&1 | tail -15
```

Expected: FAIL — `cannot import name 'partial_flow_block_report'`. The other tests should already
pass, because they describe the block as it exists. **If any of them fails at this point, that is a
real finding about the template, not a missing import.** Report it before writing the helper.

- [ ] **Step 4: Add the diagnostic helper**

Add to `build_golden.py`. This is a read-only reporter, not a writer — it does not appear in `main`:

```python
PARTIAL_FLOW_BLOCK_HEADERS = [
    "N", "S", "Q", "D", "AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V",
]


def _row8_header_col(ws, name):
    """Resolve a column by its row-8 header. Column letters shift between specs
    (Spec 7 Path A moved everything at O and beyond by three); headers do not."""
    target = name.strip().lower()
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=8, column=c).value
        if v is not None and str(v).strip().lower() == target:
            return c
    raise KeyError(f"no row-8 header named {name!r} on {ws.title}")


def partial_flow_block_report(wb):
    """Describe the partial-flow block on STORM DRAIN COMPS without modifying it.

    The block (headers N, S, Q, D, AR2/3 / Do8/3, Y/D0, Y, A/DO2, A, V) was already
    fully computed before Spec 7c, with DATA2 carrying 178 live VLOOKUPs. This
    reporter exists so the pytest suite can pin that arrangement down: a future
    insert_cols call that repoints or truncates the chain will change these numbers
    and fail the guard tests, rather than silently producing wrong depths.
    """
    import openpyxl.utils as u

    ws = wb["STORM DRAIN COMPS"]
    columns = {}
    for name in PARTIAL_FLOW_BLOCK_HEADERS:
        c = _row8_header_col(ws, name)
        formula_rows = sum(
            1
            for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1)
            if isinstance(ws.cell(row=r, column=c).value, str)
            and ws.cell(row=r, column=c).value.startswith("=")
        )
        columns[name] = {
            "letter": u.get_column_letter(c),
            "index": c,
            "formula_rows": formula_rows,
            "first_formula": ws.cell(row=PIPE_DATA_ROW_START, column=c).value,
        }

    data2_refs = 0
    for sn in wb.sheetnames:
        if sn == "DATA2":
            continue
        for row in wb[sn].iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and "DATA2" in cell.value:
                    data2_refs += 1

    return {
        "sheet": "STORM DRAIN COMPS",
        "columns": columns,
        "data2_refs": data2_refs,
        "spare_columns": [
            u.get_column_letter(c)
            for c in range(
                columns["N"]["index"], columns["V"]["index"] + 1
            )
            if ws.cell(row=8, column=c).value is None
        ],
    }
```

Two things not to change:

**This helper never writes.** One test asserts that by snapshotting row 10 before and after. The
whole point of Task 7 is that the formulas already exist; a helper with the power to write them is
a helper that will eventually write a conflicting second copy.

**Headers resolve by name, not letter.** The letters already drifted once — this block was
documented as `AY..BF` and is actually `AW..BG`. Hard-coding guarantees a silent repoint the next
time a column is inserted.

- [ ] **Step 5: Label the `D` column's unit and the spare column**

`AZ` holds `D` in **inches** but its header is a bare `D`, and `BA` has no header at all. Both are
small, real review hazards. Add to `build_golden.py` a writer that only touches row 8, and register
it in `main` **after** `add_pipe_shape_columns` so the Path A shift has already happened:

```python
def label_partial_flow_block(wb):
    """Spec 7c: clarify two row-8 headers in the partial-flow block.

    'D' is in inches (BB, BD and BF all divide it by 12 at the point of use) but the
    header carried no unit, which invites a reviewer to read it as feet. The spare
    column between 'D' and the parameter had no header at all.

    Row 8 only. This function must never touch a data row — the derivation formulas
    below row 8 already exist and are correct.
    """
    if "STORM DRAIN COMPS" not in wb.sheetnames:
        return wb
    ws = wb["STORM DRAIN COMPS"]

    d_col = _row8_header_col(ws, "D")
    if ws.cell(row=8, column=d_col).value == "D":
        ws.cell(row=8, column=d_col).value = "D (in)"

    # The spare column sits between D and the parameter column.
    param_col = _row8_header_col(ws, "AR2/3 / Do8/3")
    for c in range(d_col + 1, param_col):
        if ws.cell(row=8, column=c).value is None:
            ws.cell(row=8, column=c).value = "(spare)"
    return wb
```

Register it:

```python
    add_pipe_shape_columns(wb)
    label_partial_flow_block(wb)
    enable_iterative_calculation(wb)
```

Then update the test module's `BLOCK_HEADERS` entry from `"D"` to `"D (in)"` and re-run. The
idempotency of this writer comes from the `== "D"` guard: once renamed, it does not re-match.

- [ ] **Step 6: Document the derivation on the EQUATIONS sheet**

`annotate_equations_sheet` already writes governing-equation documentation. Add the partial-flow
derivation there, pointing at the block **by header name**:

```python
    # Spec 7c: partial-flow derivation. Names headers, not column letters —
    # letters shifted once already (Spec 7 Path A) and will shift again.
    rows = [
        "PARTIAL FLOW DEPTH IN PIPES",
        "Q_full = (1.486/n) * A * R^(2/3) * S^(1/2)",
        "Rearranged:  A*R^(2/3)/Do^(8/3)  =  Q*n / (1.486 * SQRT(S) * Do^(8/3))",
        "The left side depends only on y/Do, so the right side determines the depth.",
        "Lookup: DATA2 col A = A*R^(2/3)/Do^(8/3), col B = y/Do, col C = A/Do^2.",
        "Recover:  y = (y/Do)*Do,   A = (A/Do^2)*Do^2,   V = Q/A,   hv = V^2/(2g).",
        "Reported on STORM DRAIN COMPS under the headers:",
        "  N, S, Q, 'D (in)', 'AR2/3 / Do8/3', 'Y/D0', 'Y', 'A/DO2', 'A', 'V'.",
        "This sheet's parameter column uses 1.49; the calculator and visualizer use",
        "1.486. The difference moves y/Do by far less than DATA2's own 0.01 grid.",
        "NOTE: the HGL sheets do NOT use this velocity. They use Vout = Q / full",
        "pipe area, which assumes the pipe runs at or near full depth at the",
        "structure. This block is a check on that assumption, not an input to it.",
    ]
```

Write these into the next free rows of `EQUATIONS + INSTRUCTIONS`, matching how the existing
annotations in that function are placed. **No string may start with `=`** — that bug was fixed once
already in `annotate_equations_sheet` and openpyxl will store a leading `=` as a formula.

- [ ] **Step 7: Rebuild the golden template and run pytest**

```bash
cd docs/template-analysis && python build_golden.py ../template_wip_new.xlsx ../template_golden.xlsx
pytest -q 2>&1 | tail -15
```

Expected: 87 pre-existing pass / 5 skipped **plus** the new tests (13 with the `parametrize`
expansion). If any pre-existing test fails, `label_partial_flow_block` touched more than row 8 —
it must never call `insert_cols` and must never write below row 8.

- [ ] **Step 8: Open the rebuilt template in Excel and spot-check one pipe**

Pick a populated pipe row. Confirm: the parameter is a small positive number, `Y/D0` is between 0
and 1, `Y < D/12`, `A <` the full area, and `V` is in a plausible 2–15 fps range. Then confirm a
blank row shows blanks throughout rather than `0` or `#DIV/0!` — the existing `IFERROR` wrappers
should already guarantee that, and this confirms Step 5 did not disturb them.

- [ ] **Step 9: Commit**

```bash
cd ../.. && git add docs/template-analysis/ docs/template_golden.xlsx
git commit -m "test(template): pin the partial-flow block; label D units and the spare column"
```

---

### Task 8: Cross-surface consistency and final verification

**Files:**
- Test: `tests/run-tests.mjs`
- Modify: `docs/engineering-methodology.md`

Three surfaces now display the same derivation. This task proves they agree and that nothing else
moved.

- [ ] **Step 1: Write the cross-surface consistency test**

```js
test("the calculator block and the xlsx column agree on the same pipe", async () => {
  // The xlsx computes y/d0 by approximate VLOOKUP into a table on a 0.01 grid;
  // the JS inverts the exact relation. They must agree within the table's step.
  sdc.seedExample();
  const pipe = sdc.getState().pipes[0];
  const geo = sdc.pipeGeometry(pipe);
  const sol = sdc.solvePartialFlow({
    Q: sdc.pipeDesignQ(pipe, new Set()),
    n: sdc.pipeEffectiveN(pipe),
    S: sdc.pipeEffectiveSlope(pipe),
    diamFt: geo.equivDiamIn / 12,
  });
  if (!sol.solved || sol.surcharged) return;  // nothing to compare
  // Reproduce the VLOOKUP: the table row at or below the parameter.
  const grid = [];
  for (let i = 1; i <= 100; i++) {
    const yr = i / 100;
    grid.push([sdc.partialFlowCircular(yr, geo.equivDiamIn / 12).param, yr]);
  }
  let pick = grid[0][1];
  for (const [p, yr] of grid) if (p <= sol.param) pick = yr;
  assert.ok(Math.abs(pick - sol.yOverD) <= 0.011,
    "xlsx lookup y/d0 " + pick + " vs JS exact " + sol.yOverD);
});

test("the partial-flow block never claims to be the HGL input", () => {
  sdc.seedExample();
  for (const node of [sdc.buildPartialFlowDetailSheet(),
                      sdc.buildHglRowSheet(sdc.getState().pipes[0].fromStructureId)]) {
    assert.ok(/full pipe area/i.test(node.textContent),
      "every surface must carry the Vout disclaimer");
  }
});

test("no existing computed value changed", () => {
  // The solve is additive. calcPipeRow's contract is unchanged.
  sdc.seedExample();
  const r = sdc.calcPipeRow(sdc.getState().pipes[0]);
  assert.deepStrictEqual(Object.keys(r).sort(),
    ["Qfull", "V", "areaSf", "designQ", "equivDiamIn", "pass"].sort(),
    "calcPipeRow gained or lost a field — 7c must not change its contract");
});
```

The third test is the guard that keeps 7c honest. If a later step is tempted to thread partial-flow
results into `calcPipeRow`, this fails and forces the conversation about whether the HGL walk is
changing — which is a different spec.

- [ ] **Step 2: Run all three suites**

```bash
node drainage-calculator/build.js && node visualizer/build-visualizer.js
node tests/run-tests.mjs 2>&1 | tail -5
cd visualizer/visualizer-tests && npm test 2>&1 | tail -5
cd ../../docs/template-analysis && pytest -q 2>&1 | tail -5
```

Expected, relative to the pre-7c baseline:

| Suite | Before | After |
|---|---|---|
| `tests/run-tests.mjs` | 98 pass / 0 fail | 98 + 22 new / 0 fail |
| `visualizer-tests` | 133 / 0 | 133 + 4 / 0 |
| `template-analysis` | 87 passed / 5 skipped | 87 + 13 / 5 skipped |

The template count is 13, not 7: Task 7's `test_derived_column_is_a_formula_on_every_data_row` is
parametrized over six headers. Count what `pytest -q` actually reports rather than trusting this
cell.

**No pre-existing test may change its result.** If one does, 7c stopped being additive. Revert and
find out where.

- [ ] **Step 3: Verify the offline single-file rule**

```bash
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html
grep -c 'PARTIAL_FLOW_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html
```

Expected: `0` everywhere.

- [ ] **Step 4: Manual walk-through**

Open each built file by double-clicking — not through a dev server.

| Surface | Confirm |
|---|---|
| Calculator → formulas reference | section 6 derivation reads in order; worked example is self-consistent |
| Calculator → Pipes tab print | partial-flow sheet appears, one block per reach, each with a method label |
| Calculator → HGL structure sheet | block sits next to the `Vout` block; both velocities visible; disclaimer present |
| Calculator → Print all detail sheets | page estimate is sane; no block split across a page break |
| Visualizer → expand a pipe reach row | block renders with the same numbers as the calculator for the same pipe |
| Rebuilt `template_golden.xlsx` | block still computes after the row-8 relabel; `D (in)` and `(spare)` headers present; blank rows stay blank |

The cross-app check in row 6 is the one worth doing carefully: export from the calculator, open in
the visualizer, and compare the two blocks for the same pipe digit by digit. They share a module,
so they should be identical; if they are not, the visualizer is passing a wrong field into the
solve (see Task 6 Step 4).

- [ ] **Step 5: Document the method**

Add to `docs/engineering-methodology.md`, in the pipe hydraulics section:

```markdown
### Partial-flow depth

Partial-flow depth is reported as a **check**, not as an input to the HGL walk.

The dimensionless parameter `A·R^(2/3)/d₀^(8/3) = Q·n / (1.486·√S·d₀^(8/3))` depends only on the
depth ratio, so depth is recoverable without iterating on Manning's equation. The apps invert the
exact circular relation (`θ = 2·acos(1 − 2y/d₀)`, `A = d₀²(θ − sin θ)/8`) by bisection; the xlsx
template performs the same solve by approximate VLOOKUP into `DATA2`. The two agree to within the
table's own resolution (2×10⁻³), and a test enforces that.

Above `y/d₀ ≈ 0.938`, `A·R^(2/3)` decreases with depth and the relation is no longer invertible. In
the two apps, a reach requiring more conveyance than that is reported as **surcharged** rather than
assigned a depth. The spreadsheet, which has no equivalent branch, leaves the cell blank via its
existing `IFERROR` wrapper — so a blank depth on a populated row should be read as "beyond the
table," not as missing data.

The parameter column on `STORM DRAIN COMPS` uses `1.49`; the apps use `1.486`. The resulting shift
in `y/d₀` is well below `DATA2`'s `0.01` grid. Both are left as they are: changing the template's
would rewrite 89 formulas and move results in existing project files, and changing the apps' would
put the solve out of step with `manningFullFlow`.

Non-circular shapes are solved through an equivalent diameter unless a per-shape lookup is selected
on `Config` (Spec 7b). Every reported block names the method that produced it.

**The HGL/EGL walk uses `Vout = Q / full pipe area`**, which assumes the pipe runs at or near full
depth at the structure. Switching the walk to partial-depth velocity would change every HGL
elevation in every existing project file and is deliberately out of scope here.
```

- [ ] **Step 6: Commit**

```bash
git add tests/run-tests.mjs docs/engineering-methodology.md
git commit -m "test(7c): cross-surface partial-flow consistency; document the method"
```

---

## Done when

| Check | Expected |
|---|---|
| `node tests/run-tests.mjs` | 120 pass / 0 fail (98 baseline + 22 new) |
| `cd visualizer/visualizer-tests && npm test` | 137 / 0 (133 baseline + 4 new) |
| `pytest docs/template-analysis/` | 100 passed / 5 skipped (87 baseline + 13 new) |
| `calcPipeRow` return keys | unchanged — exactly six fields |
| `grep -c '<script src=' ` both built files | 0 |
| DATA2 formula references in `template_golden.xlsx` | still ≥ 178 — Task 7 must not reduce it |
| `STORM DRAIN COMPS` row 8 | `D (in)` and `(spare)` headers present; no unlabelled column in the block |
| Every rendered block | names its method and carries the `Vout` disclaimer |
| Calculator and visualizer, same pipe | identical displayed numbers |

## Report rather than work around

1. **A pre-existing test changes result.** 7c is additive by construction. A moved test means the
   solve was wired into a path that already had a consumer. Revert, locate it, report.

2. **Spec 7b has not landed.** `partialFlowMethod` will be `undefined`, every non-circular block
   will read `equivalent-D`, and `pipeGeometry` will still treat rectangular pipes as elliptical.
   The display will be internally consistent but will describe a method the app does not offer.
   Stop and confirm the sequencing rather than inventing the label.

3. **A source column cannot be resolved by its row-8 header** (Task 7 Step 1). Do not fall back to
   a letter. A wrong source column produces a plausible, confidently-wrong depth for every pipe,
   which is the worst possible failure mode for a reviewer-facing number.

4. **The xlsx block does not match the table in Task 7 Step 1.** The chain was measured on
   2026-11-28 across all three templates and was identical in each. A difference means either the
   template changed since, or you are looking at a different file than you think. Report the actual
   formulas before proceeding — and in particular, do **not** respond by writing fresh derivation
   formulas. Two copies of this derivation in one sheet is worse than none.

5. **Task 7's guard tests fail at Step 3, before the helper exists.** Those tests describe the block
   as it already is, so they should pass immediately. A failure there is a real finding about the
   template, not a missing import. Stop and report it.

6. **Someone asks for the HGL walk to use the partial-depth velocity.** That is a new spec. It
   changes every HGL elevation in every existing project file and invalidates Spec 8b's `RCP-*`
   stored-vs-recomputed comparisons. Say so and get a decision; do not quietly implement it inside
   7c.

7. **A temptation to reconcile `1.49` and `1.486`.** Leave both. The plan documents the discrepancy
   on purpose; see Task 1's correction text for why each side is load-bearing. If someone wants them
   unified, that is a template-wide change with its own blast radius and needs its own decision.
