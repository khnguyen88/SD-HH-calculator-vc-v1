# Dimension defaulting for non-circular pipes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `STORM DRAIN COMPS` and `pipeGeometry` compute finite values when a user enters only one of {height, width} on a rectangular or elliptical pipe. Also archive `template_wip_new_pre-repair.xlsx` into `docs/template-archive/`.

**Architecture:** Four commits. D1 moves the pre-repair file + updates its three code references. D2 adds hidden helper columns `BM` (effective height) and `BN` (effective width) on SDC; downstream formulas `BI`/`BJ`/`BK`/`BL` read from them. D3 mirrors the defaulting in `pipeGeometry`; the elliptical branch additionally degenerates to a circle when `span===rise` (an ellipse with equal axes is a circle). D4 rebuilds the calculator app.

**Tech Stack:** openpyxl + pytest for the Python side, node:test for the JS side, PowerShell + MCP Excel for end-to-end verification.

**Spec:** `docs/superpowers/specs/2026-11-30-dim-defaulting-design.md`

**Prerequisite:** none. Independent of 7c.

---

## Orientation — read before Task 1

- `PIPE_DATA_ROW_START = 10`, `PIPE_DATA_ROW_END = 98` in `build_golden.py`. Both constants already exist; do not redefine.
- Columns BI/BJ/BK/BL are the Spec 7b Slice C helper block. BM and BN are the next free columns (65 and 66) — verified unused by a repo-wide grep for `BM{r}` and `BN{r}`.
- Characterization baseline `tests/baseline/engine-baseline.json` must not move. The 5 baseline pipes all carry both dims, so the engine change only affects a branch they never take. **If a baseline pipe is found to half-populate, stop and reconcile — do not re-record.**
- Spec-1 conftest contract: `repair.py` overwrites WIP during the session. The session-teardown restore added in the prior commit `41f8111` keeps the on-disk WIP clean after pytest. Nothing in this plan changes that.
- No LLM attribution in commit messages. No push without explicit permission.

---

## Task 1: Archive the pre-repair WIP

**Files:**
- Move: `docs/template_wip_new_pre-repair.xlsx` → `docs/template-archive/template_wip_new_pre-repair.xlsx`.
- Modify: `docs/template-analysis/conftest.py` (line 26 — `BACKUP` constant).
- Modify: `docs/template-analysis/test_extract.py` (line 13 — `WIP` constant).
- Regenerate: `docs/template-analysis/pass_a.json` (auto, via `extract.py`).

- [ ] **Step 1: Verify no uncommitted work on the file**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --short docs/template_wip_new_pre-repair.xlsx
```

Expected: empty output.

- [ ] **Step 2: Enumerate all references so none are missed**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -rn "template_wip_new_pre-repair" --include="*.py" --include="*.js" --include="*.mjs" --include="*.json" --include="*.md" .
```

Expected: hits in `conftest.py`, `test_extract.py`, `pass_a.json` (pre-move value), and possibly HANDOFF/spec/plan `.md` files. The `.md` hits are historical narrative — leave them alone.

- [ ] **Step 3: Move the file**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
mkdir -p docs/template-archive
git mv docs/template_wip_new_pre-repair.xlsx docs/template-archive/template_wip_new_pre-repair.xlsx
```

- [ ] **Step 4: Update `conftest.py` BACKUP path**

In `docs/template-analysis/conftest.py`, replace:

```python
BACKUP = HERE.parent / "template_wip_new_pre-repair.xlsx"
```

with:

```python
BACKUP = HERE.parent / "template-archive" / "template_wip_new_pre-repair.xlsx"
```

- [ ] **Step 5: Update `test_extract.py` WIP path**

In `docs/template-analysis/test_extract.py`, replace:

```python
WIP = HERE.parent / "template_wip_new_pre-repair.xlsx"
```

with:

```python
WIP = HERE.parent / "template-archive" / "template_wip_new_pre-repair.xlsx"
```

- [ ] **Step 6: Update the regression test's expected source**

In `docs/template-analysis/test_extract.py`, the `test_source_is_repo_relative_path` assertion expects `"docs/template_wip_new_pre-repair.xlsx"`. Change to `"docs/template-archive/template_wip_new_pre-repair.xlsx"`:

```python
    assert src == "docs/template-archive/template_wip_new_pre-repair.xlsx", (
        f"source is {src!r}; expected "
        f"'docs/template-archive/template_wip_new_pre-repair.xlsx'"
    )
```

- [ ] **Step 7: Run test_extract to regenerate pass_a.json**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest test_extract.py -v
```

Expected: `5 passed`. The subprocess call inside `run_extract()` rewrites `pass_a.json` with the new path.

- [ ] **Step 8: Verify pass_a.json head**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
head -2 docs/template-analysis/pass_a.json
```

Expected:
```
{
  "source": "docs/template-archive/template_wip_new_pre-repair.xlsx",
```

- [ ] **Step 9: Run full pytest**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest 2>&1 | tail -3
```

Expected: `128 passed, 5 skipped` (unchanged count; no new tests yet).

- [ ] **Step 10: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template_wip_new_pre-repair.xlsx docs/template-archive/ docs/template-analysis/conftest.py docs/template-analysis/test_extract.py docs/template-analysis/pass_a.json
git commit -m "chore(docs): archive template_wip_new_pre-repair.xlsx into docs/template-archive/

The pre-repair backup is an immutable historical artifact used only
as a Pass A test fixture; living beside the live WIP at docs/ root
conflated the two. Moved under docs/template-archive/ and updated the
three code references (conftest.py BACKUP, test_extract.py WIP,
pass_a.json auto-regen). No behavior change."
```

---

## Task 2: Template dimension defaulting (BM/BN helpers)

**Files:**
- Modify: `docs/template-analysis/build_golden.py` — Slice C helper block.
- Modify: `docs/template-analysis/test_build_golden.py` — 4 new regression tests.
- Regenerate: `docs/template_golden.xlsx`.

### 2.a — Write the failing tests

- [ ] **Step 1: Append 4 formula-pattern tests**

Append to `docs/template-analysis/test_build_golden.py`:

```python
def test_bm_header_and_formula_shape(golden_built):
    """BM is the effective-height helper. Circular rows pass O through;
    non-circular rows with blank O and populated P default to P.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    assert sdc["BM8"].value == "H_eff (in)"
    for r in range(10, 99):
        f = sdc.cell(row=r, column=65).value  # BM is col 65
        assert f is not None, f"BM{r} empty"
        assert f'=IF(N{r}="circular",O{r}' in f, (
            f"BM{r} missing circular passthrough ({f!r})"
        )
        assert f'IF(AND(O{r}="",P{r}<>""),P{r},O{r})' in f, (
            f"BM{r} missing non-circular default branch ({f!r})"
        )


def test_bn_header_and_formula_shape(golden_built):
    """BN is the effective-width helper. Circular rows return blank;
    non-circular rows with blank P and populated O default to O.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    assert sdc["BN8"].value == "W_eff (in)"
    for r in range(10, 99):
        f = sdc.cell(row=r, column=66).value  # BN is col 66
        assert f is not None, f"BN{r} empty"
        assert f'=IF(N{r}="circular",""' in f, (
            f"BN{r} missing circular blank ({f!r})"
        )
        assert f'IF(AND(P{r}="",O{r}<>""),O{r},P{r})' in f, (
            f"BN{r} missing non-circular default branch ({f!r})"
        )


def test_bi_bj_bk_consume_effective_dims(golden_built):
    """BI, BJ, BK must read from BM/BN in non-circular branches so the
    dim-defaulting flows through to area / hyd. radius / equiv. diameter.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    for r in range(10, 99):
        # BI = col 61, BJ = col 62, BK = col 63
        fbi = sdc.cell(row=r, column=61).value
        fbj = sdc.cell(row=r, column=62).value
        fbk = sdc.cell(row=r, column=63).value
        for col, f in (("BI", fbi), ("BJ", fbj), ("BK", fbk)):
            assert f is not None, f"{col}{r} empty"
            # Non-circular branches must use BM/BN, not O/P.
            # Guard: the formula may still mention O/P in the circular
            # branch (BK's `IF(O="","",O)`). Assert BM{r} and BN{r}
            # appear somewhere.
            assert f"BM{r}" in f, (
                f"{col}{r} does not reference BM{r} ({f!r})"
            )
            assert f"BN{r}" in f, (
                f"{col}{r} does not reference BN{r} ({f!r})"
            )


def test_outer_guard_is_and_not_or(golden_built):
    """Non-circular BI/BJ/BK guards must be AND(BM="",BN="") so a
    half-populated row (one dim blank, other populated) is not treated
    as missing. The pre-defaulting guard was OR(O="",P="").
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    for r in range(10, 99):
        for col_idx, col_name in ((61, "BI"), (62, "BJ"), (63, "BK")):
            f = sdc.cell(row=r, column=col_idx).value
            assert f"OR(O{r}" not in f, (
                f"{col_name}{r} still carries OR(O=...,P=...) guard: {f!r}"
            )
            assert f'AND(BM{r}="",BN{r}="")' in f, (
                f"{col_name}{r} missing AND guard on BM/BN: {f!r}"
            )
```

- [ ] **Step 2: Run the new tests, expect FAIL**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest test_build_golden.py::test_bm_header_and_formula_shape test_build_golden.py::test_bn_header_and_formula_shape test_build_golden.py::test_bi_bj_bk_consume_effective_dims test_build_golden.py::test_outer_guard_is_and_not_or -v 2>&1 | tail -15
```

Expected: 4 FAILed with the first being `BM8` header missing.

### 2.b — Implement BM/BN helpers + rewrite BI/BJ/BK

- [ ] **Step 3: Add BM/BN headers**

In `docs/template-analysis/build_golden.py`, find the block that sets `ws["BL8"]` (around line 967). Immediately after it, add:

```python
    ws["BM8"] = "H_eff (in)"
    ws["BN8"] = "W_eff (in)"
```

- [ ] **Step 4: Rewrite the per-row loop's BI/BJ/BK + add BM/BN**

In `docs/template-analysis/build_golden.py`, replace the existing `BK{r}`, `BI{r}`, `BJ{r}` assignments (which start around line 972 and extend through line 1006) with:

```python
        # BM: effective height (in). Circular passes O through;
        # non-circular with blank O and populated P defaults to P.
        ws[f"BM{r}"] = (
            f'=IF(N{r}="circular",O{r},'
            f'IF(AND(O{r}="",P{r}<>""),P{r},O{r}))'
        )
        # BN: effective width (in). Circular is blank;
        # non-circular with blank P and populated O defaults to O.
        ws[f"BN{r}"] = (
            f'=IF(N{r}="circular","",'
            f'IF(AND(P{r}="",O{r}<>""),O{r},P{r}))'
        )
        # BK: equivalent diameter (in), shape-aware.
        # Non-circular branches read effective dims (BM/BN) so a
        # half-populated row still computes. Guard is AND on the
        # effective dims so a defaulted pair is treated as populated.
        ws[f"BK{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",2*BM{r}*BN{r}/(BM{r}+BN{r})),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",SQRT(BM{r}*BN{r})),'
            f'IF(O{r}="","",O{r})))'
        )
        # BI: Area A (sf per barrel).
        ws[f"BI{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",BM{r}*BN{r}/144),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",PI()*BM{r}*BN{r}/(4*144)),'
            f'IF(O{r}="","",PI()*O{r}^2/(4*144))))'
        )
        # BJ: Hydraulic radius R = A/P, shape-aware.
        #   circular:    R = D/4 = BK/48 ft (circle identity).
        #   rectangular: R = BM*BN / (2*(BM+BN)) inches, /12 for ft -> /(24*(BM+BN)).
        #   elliptical:  R = A / Ramanujan-I perimeter. Simplifies to
        #                BM*BN / (24*(3*(BM+BN) - sqrt((3BM+BN)(BM+3BN)))).
        ws[f"BJ{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",'
            f'IFERROR(BM{r}*BN{r}/(24*(BM{r}+BN{r})),"")),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",'
            f'IFERROR(BM{r}*BN{r}/(24*(3*(BM{r}+BN{r})'
            f'-SQRT((3*BM{r}+BN{r})*(BM{r}+3*BN{r})))),"")),'
            f'IFERROR(BK{r}/48,"")))'
        )
```

Note: The circular branches of BI/BJ/BK still use `O{r}` directly, not `BM{r}` — intentional. BM passes O through for circular, so the output would be identical, but reading `O` directly makes the circular branch clearer.

- [ ] **Step 5: Update BL (DATA3 block-start) to use BM/BN**

Find the `BL{r}` assignment (around line 1096). Replace `O{r}` with `BM{r}` and `P{r}` with `BN{r}`:

```python
        ws[f"BL{r}"] = (
            f'=IF(N{r}="elliptical",'
            f'IFERROR(MATCH(BM{r}&"x"&BN{r},DATA3!$A$2:$A$1601,0)+1,""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(MATCH(ROUND(IF(BN{r}=0,"",BM{r}/BN{r}),0),DATA3!$F$2:$F$401,0)+1,""),'
            f'""))'
        )
```

- [ ] **Step 6: Regenerate the golden**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
python docs/template-analysis/build_golden.py docs/template_wip_new.xlsx docs/template_golden.xlsx
```

Expected: `wrote docs/template_golden.xlsx`.

- [ ] **Step 7: Run the 4 new tests, expect PASS**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest test_build_golden.py::test_bm_header_and_formula_shape test_build_golden.py::test_bn_header_and_formula_shape test_build_golden.py::test_bi_bj_bk_consume_effective_dims test_build_golden.py::test_outer_guard_is_and_not_or -v 2>&1 | tail -10
```

Expected: `4 passed`.

- [ ] **Step 8: Run full pytest**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/docs/template-analysis
python -m pytest 2>&1 | tail -3
```

Expected: `132 passed, 5 skipped` (128 + 4 new).

### 2.c — MCP Excel end-to-end check

- [ ] **Step 9: Open the regenerated golden via MCP and verify the degenerate rectangular square case**

Use the MCP Excel tools:
1. `mcp__excel__file open` on `docs/template_golden.xlsx`.
2. Via `mcp__excel__range_edit set-values` — stage a disposable override on row 10 setting `N10="rectangular"`, `O10=24`, `P10=""`. Record prior values.
3. `mcp__excel__range_read get-values` on `BM10:BN10`, `BI10:BK10` — assert BM10=24, BN10=24, BI10=4.0 sf, BK10=24.
4. Restore prior values of N/O/P on row 10.
5. Close the workbook (`save: false` so the probe values do not persist).

If MCP Excel is unavailable (cannot open), skip to Step 10 and rely on the pytest coverage.

- [ ] **Step 10: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template-analysis/build_golden.py docs/template-analysis/test_build_golden.py docs/template_golden.xlsx
git commit -m "feat(template): default missing dim to the sibling dim for rect/ell pipes

Add hidden helper columns BM (effective height) and BN (effective
width) on STORM DRAIN COMPS. BI/BJ/BK/BL now read from BM/BN in
the non-circular branches so a row with only O or only P populated
still computes finite area, hydraulic radius, and equivalent diameter.
The outer guard switches from OR(O=\"\",P=\"\") to AND(BM=\"\",BN=\"\"),
treating a defaulted pair as populated.

Rectangular with one dim becomes a square. Elliptical with one axis
becomes a circle (BI/BJ/BK produce the same values as the circular
branch via identity). DATA3-based partial-flow columns (BC/BD/BE)
may return \"\" for degenerate cases where DATA3 has no matching key;
accepted per spec.

Spec: docs/superpowers/specs/2026-11-30-dim-defaulting-design.md."
```

---

## Task 3: Engine pipeGeometry dimension defaulting

**Files:**
- Modify: `drainage-calculator/lib/calc-engine.js` — `pipeGeometry` rectangular + elliptical branches.
- Create: `tests/engine-dim-defaulting.test.mjs`.

### 3.a — Write failing tests

- [ ] **Step 1: Create the new test file**

Write `tests/engine-dim-defaulting.test.mjs`:

```javascript
// Dimension defaulting (2026-11-30): pipeGeometry defaults a missing
// WxH dim to the sibling for non-circular pipes. Rectangular with one
// dim becomes a square. Elliptical with one axis degenerates to a
// circle (ellipticalLookup does not cover equal-axis).
//
// The characterization baseline must NOT move. The 5 baseline pipes
// all carry both dims and never take the new branch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../drainage-calculator/lib/calc-engine.js");

// pipeGeometry depends on setState being called at least once.
engine.setState({
  pipes: [], structures: [], drainage: [], kb: [], pipeMaterials: [],
  rainfall: {}, hydraulics: {}, project: "",
});

test("rectangular w-only defaults h = w (square)", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "24" });
  assert.ok(got, "pipeGeometry returned null for size='24'");
  const ref = engine.pipeGeometry({ shape: "rectangular", size: "24x24" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("rectangular h-only defaults w = h (square, via 'x36')", () => {
  const got = engine.pipeGeometry({ shape: "rectangular", size: "x36" });
  assert.ok(got, "pipeGeometry returned null for size='x36'");
  const ref = engine.pipeGeometry({ shape: "rectangular", size: "36x36" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("elliptical span-only degenerates to circle of diameter span", () => {
  const got = engine.pipeGeometry({ shape: "elliptical", size: "30" });
  assert.ok(got, "pipeGeometry returned null for elliptical size='30'");
  const ref = engine.pipeGeometry({ shape: "circular", size: "30" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("elliptical rise-only degenerates to circle of diameter rise", () => {
  const got = engine.pipeGeometry({ shape: "elliptical", size: "x42" });
  assert.ok(got, "pipeGeometry returned null for elliptical size='x42'");
  const ref = engine.pipeGeometry({ shape: "circular", size: "42" });
  assert.equal(got.areaSf, ref.areaSf);
  assert.equal(got.equivDiamIn, ref.equivDiamIn);
  assert.equal(got.hydraulicRadiusFt, ref.hydraulicRadiusFt);
});

test("both dims empty still returns null", () => {
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "" }), null);
  assert.equal(engine.pipeGeometry({ shape: "elliptical", size: "" }), null);
});

test("zero or negative single dim returns null", () => {
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "0" }), null);
  assert.equal(engine.pipeGeometry({ shape: "rectangular", size: "-5" }), null);
});
```

- [ ] **Step 2: Add the test file to the suite's package**

Confirm `tests/package.json` picks up `*.test.mjs` under `tests/`. If `npm run test:unit` uses `node --test`, it already does.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
cat package.json | grep -A1 '"test"'
```

Expected: `"test": "node --test"` or similar; no change needed.

- [ ] **Step 3: Run the new tests, expect FAIL**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
node --test engine-dim-defaulting.test.mjs 2>&1 | tail -15
```

Expected: FAILs on "pipeGeometry returned null for size='24'" (defaulting not yet implemented).

### 3.b — Implement the defaulting

- [ ] **Step 4: Patch the rectangular branch**

In `drainage-calculator/lib/calc-engine.js`, locate the rectangular branch of `pipeGeometry` (around lines 547–561). Replace:

```javascript
    } else if(row.shape==="rectangular"){
      // Spec 7b Task 6: rectangular branch. size is "<W>x<H>" in inches.
      // Area and hydraulic radius use true closed-conduit geometry; the
      // equivDiamIn field matches the xlsx BK formula (2BH/(B+H)) for
      // callers that need a single diameter-like scalar for display.
      const parts = String(row.size||"").toLowerCase().split(/x/);
      const w = parseFloat(parts[0]), h = parseFloat(parts[1]);
      if(!isFinite(w) || !isFinite(h) || w<=0 || h<=0) return null;
```

with:

```javascript
    } else if(row.shape==="rectangular"){
      // Spec 7b Task 6: rectangular branch. size is "<W>x<H>" in inches.
      // Dimension defaulting (2026-11-30): if only one of {w,h} is
      // finite, copy it to the other — a square is the natural
      // interpretation of a rectangular pipe with one dim. Matches
      // template BM/BN behavior so UI and xlsx export agree.
      const parts = String(row.size||"").toLowerCase().split(/x/);
      let w = parseFloat(parts[0]), h = parseFloat(parts[1]);
      if(!isFinite(w) && isFinite(h)) w = h;
      if(!isFinite(h) && isFinite(w)) h = w;
      if(!isFinite(w) || !isFinite(h) || w<=0 || h<=0) return null;
```

Then the rest of the branch (area computation, return object) stays the same.

- [ ] **Step 5: Patch the elliptical branch with circle-degenerate fallback**

In `drainage-calculator/lib/calc-engine.js`, locate the elliptical branch (around lines 562–578). Replace:

```javascript
    } else {
      // elliptical (default; also covers blank/unknown shape for backwards
      // compatibility with legacy rows that only recorded span/rise).
      const parts = String(row.size||"").toLowerCase().split(/x/);
      const span = parseFloat(parts[0]), rise = parseFloat(parts[1]);
      if(!isFinite(span) || !isFinite(rise)) return null;
      const look = ellipticalLookup(span, rise);
      if(!look) return null;
      return {
        areaSf: look.earea,
        equivDiamIn: look.cdia,
        // Elliptical keeps the circular-equivalent R so the engine's
        // characterization baseline is preserved. partial_flow_tables.py
        // is the source of truth if a reviewer wants true elliptical R.
        hydraulicRadiusFt: (look.cdia/12) / 4,
      };
    }
```

with:

```javascript
    } else {
      // elliptical (default; also covers blank/unknown shape for backwards
      // compatibility with legacy rows that only recorded span/rise).
      const parts = String(row.size||"").toLowerCase().split(/x/);
      let span = parseFloat(parts[0]), rise = parseFloat(parts[1]);
      // Dimension defaulting (2026-11-30): if only one axis is finite,
      // copy it to the other.
      if(!isFinite(span) && isFinite(rise)) span = rise;
      if(!isFinite(rise) && isFinite(span)) rise = span;
      if(!isFinite(span) || !isFinite(rise) || span<=0 || rise<=0) return null;
      // Degenerate case: an ellipse with equal axes IS a circle.
      // Fall back to the circular computation since ellipticalLookup
      // only covers the HDS-5 Chart 24 non-circular sizes.
      if(span === rise){
        return {
          areaSf: circularAreaSf(span),
          equivDiamIn: span,
          hydraulicRadiusFt: (span/12) / 4,
        };
      }
      const look = ellipticalLookup(span, rise);
      if(!look) return null;
      return {
        areaSf: look.earea,
        equivDiamIn: look.cdia,
        // Elliptical keeps the circular-equivalent R so the engine's
        // characterization baseline is preserved. partial_flow_tables.py
        // is the source of truth if a reviewer wants true elliptical R.
        hydraulicRadiusFt: (look.cdia/12) / 4,
      };
    }
```

- [ ] **Step 6: Run the new engine tests, expect PASS**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
node --test engine-dim-defaulting.test.mjs 2>&1 | tail -10
```

Expected: `pass 6, fail 0`.

- [ ] **Step 7: Run the full tests/ suite**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
npm test 2>&1 | tail -8
```

Expected: `pass 126` (120 pre-this-work + 6 new). If the characterization baseline test fails, **stop** — one of the 5 baseline pipes has triggered the new branch unexpectedly. Investigate; do not re-record the baseline.

- [ ] **Step 8: Verify characterization baseline unmoved**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
```

Expected: `68fc63b`.

- [ ] **Step 9: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add drainage-calculator/lib/calc-engine.js tests/engine-dim-defaulting.test.mjs
git commit -m "feat(engine): default missing WxH dim to the sibling for non-circular pipes

pipeGeometry's rectangular and elliptical branches now copy a finite
single dim to the missing sibling. A rectangular pipe entered as
'24' or 'x36' resolves to a square. An elliptical pipe entered as
'30' or 'x42' falls back to a circle of the same diameter (an
ellipse with equal axes is a circle; ellipticalLookup does not
cover equal-axis so the explicit degenerate fallback is required).

Mirrors the template's BM/BN behavior so UI and xlsx export stay
in agreement. Characterization baseline unchanged (68fc63b) — the 5
baseline pipes all carry both dims and never take the new branch.

Spec: docs/superpowers/specs/2026-11-30-dim-defaulting-design.md."
```

---

## Task 4: Rebuild the calculator app

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator.html` — rebuilt output; dev file unchanged.

- [ ] **Step 1: Rebuild**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node drainage-calculator/build.js 2>&1 | tail -2
```

Expected: `Built: 296 KB dev -> 1227 KB dist` (size may differ slightly).

- [ ] **Step 2: Confirm the dev file is unchanged**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --short drainage-calculator/
```

Expected: only `storm-drain-design-calculator.html` shows `M`. The `-dev.html` file must not appear.

- [ ] **Step 3: Confirm offline rule**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html
grep -c 'CALC_ENGINE_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html
```

Expected: both `0`.

- [ ] **Step 4: Confirm rebuild reproducibility**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node drainage-calculator/build.js 2>&1 | tail -1
git status --short drainage-calculator/storm-drain-design-calculator.html
```

Expected: still shows `M` (same single staged change — two runs produce identical output; a re-run does not re-dirty).

- [ ] **Step 5: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add drainage-calculator/storm-drain-design-calculator.html
git commit -m "build(calc): rebuild to embed the dim-defaulting golden + engine

Picks up both D2 (template BM/BN helpers) and D3 (engine
pipeGeometry defaulting). No dev-file changes; pure rebuild."
```

---

## Task 5: Final verification sweep + HANDOFF update

- [ ] **Step 1: Run every test suite**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd tests && npm test 2>&1 | tail -3
```

Expected: `pass 126`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd visualizer/visualizer-tests && npm test 2>&1 | tail -3
```

Expected: `pass 133`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd qa-qc-checker/qaqc-tests && npm test 2>&1 | tail -3
```

Expected: `pass 104`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd docs/template-analysis && python -m pytest 2>&1 | tail -3
```

Expected: `132 passed, 5 skipped`.

- [ ] **Step 2: Confirm clean working tree**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain
```

Expected: empty.

- [ ] **Step 3: Confirm baseline unmoved**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
```

Expected: `68fc63b`.

- [ ] **Step 4: Update HANDOFF**

In `docs/HANDOFF.md`, under §7 "Cleared on 2026-11-30:", append:

```markdown
- `docs/template_wip_new_pre-repair.xlsx` archived into
  `docs/template-archive/`. `conftest.py`, `test_extract.py`, and
  `pass_a.json` updated to the new path. No behavior change.
- Template + engine now default a missing dimension to its sibling
  for rectangular and elliptical pipes. SDC gains hidden helpers
  BM (effective height) and BN (effective width); BI/BJ/BK/BL read
  them. `pipeGeometry` mirrors the defaulting; an elliptical pipe
  with equal axes degenerates to a circle. Characterization baseline
  unchanged at 68fc63b. Spec:
  `docs/superpowers/specs/2026-11-30-dim-defaulting-design.md`.
```

- [ ] **Step 5: Commit HANDOFF update**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/HANDOFF.md
git commit -m "docs(handoff): record pre-repair archive + dim-defaulting rollout"
```

- [ ] **Step 6: Final commit summary**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log --oneline origin/main..main
```

Expected (top down): Task 5 handoff, Task 4 rebuild, Task 3 engine, Task 2 template, Task 1 archive, spec commit, and whatever was already on `main..origin/main`. Five new commits from this plan (D1–D4 + handoff). Nothing pushed.

---

## Done when

- `docs/template_wip_new_pre-repair.xlsx` is gone from `docs/`; file lives at `docs/template-archive/`. `pass_a.json` carries the new path.
- `STORM DRAIN COMPS` has `BM` (col 65) and `BN` (col 66) helper columns. BI/BJ/BK/BL reference them.
- `pipeGeometry` returns a finite geometry for `{shape:"rectangular", size:"24"}`, `"x36"`, `{shape:"elliptical", size:"30"}`, `"x42"`.
- All four test suites pass: `tests` (126), `visualizer-tests` (133), `qaqc-tests` (104), `docs/template-analysis` pytest (132 passed / 5 skipped).
- Characterization baseline still at `68fc63b`.
- Calculator built file is reproducible and single-file/offline (0 `<script src=`, 0 `PLACEHOLDER`).
- HANDOFF §7 reflects the archive + the dim-defaulting rollout.
- Five new commits on local `main`. Nothing pushed.

---

## Report rather than work around

Stop and report if any of these occurs:

1. **A baseline pipe triggers the new engine branch.** The characterization baseline must stay at `68fc63b`; if a baseline row half-populates, it's either stale data or a semantic shift. Investigate; do not re-record.
2. **`ellipticalLookup` returns a non-null result for `span === rise`.** The degenerate fallback assumes it doesn't; if it does (because a future data update added equal-axis entries), the explicit fallback is redundant but not wrong — leave it in place for clarity.
3. **A DATA3 partial-flow column (BC/BD/BE) returns a numeric value for a degenerate square or circle-via-elliptical row.** Means DATA3 has a matching key we didn't expect; verify the key, update the spec's non-goal if it now changes.
4. **The pytest `UserWarning` about WIP SHA drift changes shape.** Pre-existing and expected; if its text changes, the conftest change in `41f8111` was perturbed.
5. **The rebuild in Task 4 changes `-dev.html`.** The build script is one-way (dev → dist); if dev drifts, someone edited the built file and `build.js` has a round-trip somewhere. Investigate.
