# K10 `XLOOKUP` cascade fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `STORM DRAIN COMPS!K10..K98` ("Time to Inlet" per pipe, cumulative upstream) from returning `#NAME?` and cascading errors through `L, M, AY, X` in every data row of the WIP and golden templates.

**Architecture:** The current K-column formula uses `XLOOKUP(A, IF(ROW()=ROW(),"",$B$10:$B$98), $K$10:$K$98+$X$10:$X$98, E)` — a self-masking IF-array inside XLOOKUP combined with an array-add return_array. Isolated diagnostics showed the IF mask alone works and single-array XLOOKUP works, but the two in combination with the self-referencing `$K$10:$K$98` yields `#NAME?` even with iterative calculation enabled. Replace with a non-array-add `INDEX`/`MATCH` pattern wrapped in `IFERROR`, which my own COM diagnostic verified returns the correct fallback value for the row-10 case.

**Tech Stack:** openpyxl in `docs/template-analysis/build_golden.py`, pytest for the regression test, PowerShell COM for end-to-end Excel verification.

**Spec:** None (this is a template-correctness bug fix).

**Prerequisite:** none. Independent of 7c. Independent of AM/AS (already fixed in `24bd53b`).

---

## Orientation — read this before Task 1

### What the K column means

`STORM DRAIN COMPS!E` is **Time to Inlet** (user input / `C_FACTOR!V` lookup per from-structure). `K` is the **governing Time to Inlet for this pipe**: whichever is larger, (a) this pipe's local inlet time, or (b) the longest upstream (Time to Inlet + Time in Pipe) that drains into this pipe's "From" structure.

`K10` is the first data row. In the current template `A10 = 'I-3'` — a drainage inlet, nothing upstream. So `K10` should equal `E10 = 10.00` (the inlet's own time). It currently returns `#NAME?`.

### The failing formula (WIP; golden has the shifted-X variant)

```
K10 =
IF(E10="","",
   MAX(
      XLOOKUP(
         A10,
         IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98),
         $K$10:$K$98+$X$10:$X$98,
         E10
      ),
      E10
   )
)
```

In the golden, `$X$10:$X$98` is rewritten to `$AA$10:$AA$98` by Spec 7b Path A column insertion (X was "Time in Pipe (min)"; it moved to AA). The failure is identical in both files.

### Diagnostic evidence (run in Excel 365 desktop via COM, iterative calc enabled, max 100 iterations, max change 0.001)

| Expression | Result |
|---|---|
| `=XLOOKUP(A10, $B$10:$B$98, $K$10:$K$98, E10)` | `10` — works |
| `=XLOOKUP(A10, $B$10:$B$98, $AA$10:$AA$98, E10)` | `10` — works |
| `=XLOOKUP(A10, IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98), $K$10:$K$98, E10)` | `10` — works |
| `=$K$10:$K$98+$AA$10:$AA$98` *(in a scalar cell)* | `#VALUE!` — expected (implicit intersection on a dynamic array) |
| `=SUM($K$10:$K$98+$AA$10:$AA$98)` | `#VALUE!` — the array-add fails under SUM too |
| `=XLOOKUP(A10, $B$10:$B$98, $K$10:$K$98+$AA$10:$AA$98, E10)` | `10` — array-add inside XLOOKUP works |
| **Actual K10 formula (IF-mask + array-add + self-ref)** | **`#NAME?`** |
| `=IFERROR(INDEX($K$10:$K$98+$AA$10:$AA$98, MATCH(A10,$B$10:$B$98,0)), E10)` | `10` — candidate fix evaluates |
| `=MAX(E10, IFERROR(INDEX($K$10:$K$98+$AA$10:$AA$98, MATCH(A10,$B$10:$B$98,0)), E10))` | `10.00` — full candidate fix evaluates |

The failure mode is the **combination of all three** — IF-mask, array-add return, and a self-referencing `$K$10:$K$98` — even with iterative calc enabled. Isolating any one piece of the combo works.

### Design decisions settled before Task 1

1. **The fix will use `INDEX(array, MATCH(...))` with `IFERROR` fallback**, not XLOOKUP. The diagnostic candidate `MAX(E10, IFERROR(INDEX($K$10:$K$98+$AA$10:$AA$98, MATCH(A10, $B$10:$B$98, 0)), E10))` evaluates cleanly. No new functions beyond what the rest of the template already uses (`IFERROR`, `INDEX`, `MATCH`).
2. **The self-mask (`IF(ROW()=ROW(), "", ...)`) is dropped.** Its intent was to exclude the current row from matching, but `A10 = B10` is semantically a pipe draining into itself, which `MATCH(A10, $B$10:$B$98, 0)` would match on row 10 and immediately circular-depend on K10 again. That is a user data error, and the safer place to defend it is a QA/QC `GEO-*` rule (`A != B` per pipe), not inside every K-column formula. If the self-mask is judged load-bearing after all, re-introduce it as a `MATCH(A10, IF(ROW($B$10:$B$98)<>ROW(), $B$10:$B$98), 0)` — but only if Task 1's diagnostic shows a real loop-pipe case in the WIP.
3. **The fix must be re-applied by `build_golden.py`, not hand-patched into the WIP.** `docs/template_wip_new.xlsx` is dirty by design (test harness rewrites it). The correctness-fix pipeline for the SDC sheet already lives in `build_golden.py` — see commits `87ca396` (X/AW/AX/BJ) and `24bd53b` (AM/AS). Extend that pattern.
4. **The K column keeps its name and column letter.** Downstream formulas (`L`, `M` = `J*L`, and 25 other K-reading formulas) are all well; only K itself is broken.

### Files

- `docs/template-analysis/build_golden.py` — add a K-column rewrite in the per-row-formula fix pass that already handles X/AW/AX/AM/AS/BJ.
- `docs/template-analysis/test_build_golden.py` — add a regression test that asserts K10's formula is the new pattern and (via openpyxl load_workbook + data_only=False) that the formula string does not contain the broken `XLOOKUP(..., IF(ROW(...)=ROW(),...),..., ...+...)` triple.
- `docs/template_golden.xlsx` — regenerated as part of the commit.

---

## File Structure

| File | Role |
|---|---|
| `docs/template-analysis/build_golden.py` | Owner of the K-column rewrite. One new override block added to the existing per-row override list. |
| `docs/template-analysis/test_build_golden.py` | Pytest module. One new test `test_k_column_no_broken_xlookup` plus one asserting the row-10 Excel-evaluated value equals `E10`. |
| `docs/template_golden.xlsx` | Regenerated output. Not hand-edited. |
| `docs/HANDOFF.md` | Updated to move K10 from "open" to "closed" in §2 when the fix lands. |

---

## Task 1: Nail down the exact failure and confirm the fix pattern

**Files:**
- Create: `docs/template-analysis/_diag_k10.py` *(throwaway, deleted at end of Task 1)*

Purpose of Task 1 is to independently reproduce the diagnostic evidence above against the **current on-disk** golden, so the plan's inherited data cannot be stale after a future regenerate.

- [ ] **Step 1: Write a one-shot diagnostic**

Create `docs/template-analysis/_diag_k10.py`:

```python
"""Throwaway diagnostic for the K10 #NAME? bug. Delete after the fix commits."""
from openpyxl import load_workbook

GOLDEN = "docs/template_golden.xlsx"
wb = load_workbook(GOLDEN, data_only=False)
sdc = wb["STORM DRAIN COMPS"]

print("K10 formula:", repr(sdc["K10"].value))
print("K10 references self:", "$K$10:$K$98" in str(sdc["K10"].value))
print("K10 uses XLOOKUP:", "XLOOKUP" in str(sdc["K10"].value))
print("K10 uses array-add return:", "+$X$10:$X$98" in str(sdc["K10"].value) or "+$AA$10:$AA$98" in str(sdc["K10"].value))
```

- [ ] **Step 2: Run it and capture output**

```bash
cd docs/template-analysis
python _diag_k10.py
```

Expected output: formula is the IF-mask + array-add + self-ref pattern, all three booleans `True`.

- [ ] **Step 3: Confirm Excel evaluation against today's golden (optional but cheap — skip only if Excel is not installed locally)**

Write a PowerShell one-liner and confirm `K10` text equals `#NAME?`. This repeats the handoff's finding and protects against the hypothesis that a later openpyxl/Excel version resolves it on its own.

```powershell
$e = New-Object -ComObject Excel.Application
$e.Visible = $false
$wb = $e.Workbooks.Open("$pwd\..\..\docs\template_golden.xlsx")
$sdc = $wb.Worksheets.Item("STORM DRAIN COMPS")
$wb.Application.CalculateFull()
Write-Host ("K10 text: {0}" -f $sdc.Range("K10").Text)
$wb.Close($false); $e.Quit()
```

Expected: `K10 text: #NAME?`. If instead it evaluates to a number, **stop** — the bug is already fixed in a dependency update and this plan is unnecessary; delete the diagnostic and close out.

- [ ] **Step 4: Delete the diagnostic**

```bash
rm docs/template-analysis/_diag_k10.py
```

- [ ] **Step 5: No commit** — Task 1 is confirmation only, no file persists.

---

## Task 2: Add the K-column rewrite to `build_golden.py`

**Files:**
- Modify: `docs/template-analysis/build_golden.py` — extend the per-row override pass that already contains the AM, AS, X, AW, AX, BJ rewrites.

The existing override pass pattern (from commit `24bd53b`, AM/AS):

```python
# In build_golden.py, inside the SDC post-processing pass that
# rewrites per-row formulas with correct semantic targets.
for r in range(FIRST_DATA_ROW, LAST_DATA_ROW + 1):
    sdc[f"AM{r}"] = f'=IF(S{r}="","",S{r})'
    sdc[f"AS{r}"] = (
        f'=IF(OR(W{r}="",Q{r}="",BI{r}="",BI{r}=0),"",W{r}/Q{r}/BI{r})'
    )
```

Find that block (grep `AM{r}` in `build_golden.py`) and extend it with the K rewrite below it. **Do not refactor the block or change ordering of existing rewrites.**

- [ ] **Step 1: Write the failing test first**

Append to `docs/template-analysis/test_build_golden.py`:

```python
def test_k_column_is_non_array_add_pattern(golden_wb):
    """K must not use the XLOOKUP-with-IF-mask-and-array-add pattern that
    returns #NAME? in Excel 365. See docs/superpowers/plans/
    2026-11-30-k10-xlookup-fix.md for the diagnostic.
    """
    sdc = golden_wb["STORM DRAIN COMPS"]
    for r in range(10, 99):  # data rows
        f = sdc.cell(row=r, column=11).value  # K is col 11
        assert f is not None, f"K{r} empty"
        assert "XLOOKUP" not in f, (
            f"K{r} still uses XLOOKUP ({f!r}); expected INDEX/MATCH"
        )
        # Positive assertion — must be the new pattern
        assert "INDEX($K$10:$K$98+$AA$10:$AA$98" in f, (
            f"K{r} is not the expected INDEX/MATCH pattern ({f!r})"
        )
        assert f"MATCH(A{r},$B$10:$B$98,0)" in f, (
            f"K{r} MATCH clause malformed ({f!r})"
        )
```

- [ ] **Step 2: Run it to verify it fails**

```bash
cd docs/template-analysis
python -m pytest test_build_golden.py::test_k_column_is_non_array_add_pattern -v
```

Expected: FAIL, assertion "K10 still uses XLOOKUP" or "K10 is not the expected INDEX/MATCH pattern".

- [ ] **Step 3: Add the K rewrite to `build_golden.py`**

Locate the AM/AS block introduced by `24bd53b` and add immediately after it:

```python
for r in range(FIRST_DATA_ROW, LAST_DATA_ROW + 1):
    # K — "governing Time to Inlet": max of this pipe's E, or any
    # upstream (K + Time-in-Pipe) that drains into this pipe's "From".
    # Non-array-add INDEX/MATCH pattern; the previous XLOOKUP + IF-mask +
    # array-add return returned #NAME? in Excel 365 even with iterative
    # calculation enabled. See docs/superpowers/plans/
    # 2026-11-30-k10-xlookup-fix.md.
    sdc[f"K{r}"] = (
        f'=IF(E{r}="","",'
        f'MAX(E{r},'
        f'IFERROR(INDEX($K$10:$K$98+$AA$10:$AA$98,'
        f'MATCH(A{r},$B$10:$B$98,0)),E{r})))'
    )
```

Note: `$AA$10:$AA$98` is the post-Spec-7b-Path-A column for "Time in Pipe (min)". If a future column insertion moves it, Spec 7b's `_shift_refs_to_sdc` will shift it, so this literal is the correct source of truth today.

- [ ] **Step 4: Regenerate the golden**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
python docs/template-analysis/build_golden.py docs/template_wip_new.xlsx docs/template_golden.xlsx
```

Expected: `wrote docs/template_golden.xlsx`.

- [ ] **Step 5: Run the test**

```bash
cd docs/template-analysis
python -m pytest test_build_golden.py::test_k_column_is_non_array_add_pattern -v
```

Expected: PASS.

- [ ] **Step 6: Run the full pytest suite**

```bash
cd docs/template-analysis
python -m pytest
```

Expected: `126 passed, 5 skipped` (one new test moves the count to `127 passed`). If any pre-existing test fails, **stop** — the K rewrite has broken another formula's assumptions. Diagnose before proceeding.

- [ ] **Step 7: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template-analysis/build_golden.py docs/template-analysis/test_build_golden.py docs/template_golden.xlsx
git commit -m "fix(template): replace K-column XLOOKUP array-add with INDEX/MATCH

K10..K98 used XLOOKUP(A, IF-masked-B, \$K+\$AA, E) which returned
#NAME? in Excel 365 even with iterative calc enabled — the combo of
self-mask, array-add return, and self-referencing \$K\$10:\$K\$98 was
rejected while any one piece worked in isolation. The cascade broke
L (Rain Intensity), M (Q = J*L), AY (Q/barrel), and X (Q/A velocity)
for every data row with a populated pipe.

Replaced with MAX(E, IFERROR(INDEX(\$K+\$AA, MATCH(A, \$B, 0)), E)).
Semantics preserved: fall back to E when no upstream pipe drains into
this From-structure. Self-mask dropped; A=B (pipe into itself) is a
data error better flagged by a QA/QC geometry rule than wrapped into
every K cell.

Pre-existing in the WIP since b194d8c; surfaced by the Spec 7b column
shift that moved \$X -> \$AA and caused Excel to cache row-10 values.
Plan: docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md."
```

---

## Task 3: End-to-end Excel verification

**Files:**
- Create: `docs/template-analysis/_verify_k10.ps1` *(throwaway; deleted after)*

- [ ] **Step 1: Write the verifier**

```powershell
# docs/template-analysis/_verify_k10.ps1
$path = (Resolve-Path "..\template_golden.xlsx").Path
$e = New-Object -ComObject Excel.Application
$e.Visible = $false
$e.DisplayAlerts = $false
try {
    $wb = $e.Workbooks.Open($path)
    $sdc = $wb.Worksheets.Item("STORM DRAIN COMPS")
    $wb.Application.CalculateFull()
    $pass = $true
    foreach ($col in @("K","L","M","X","AY")) {
        $t = $sdc.Range("${col}10").Text
        $status = if ($t -eq "#NAME?" -or $t -eq "#VALUE!" -or $t -eq "#REF!") { "FAIL"; $pass = $false } else { "OK" }
        Write-Host ("{0,-4} text='{1,-10}' -> {2}" -f $col, $t, $status)
    }
    $k10 = $sdc.Range("K10").Value2
    if ($k10 -ne 10) {
        Write-Host ("K10 value is {0}, expected 10 (no upstream, fall through to E10)" -f $k10)
        $pass = $false
    }
    if ($pass) { Write-Host "PASS" } else { Write-Host "FAIL"; exit 1 }
    $wb.Close($false)
} finally {
    $e.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($e) | Out-Null
}
```

- [ ] **Step 2: Run it**

```bash
cd docs/template-analysis
powershell.exe -NoProfile -ExecutionPolicy Bypass -File _verify_k10.ps1
```

Expected output:
```
K    text='10.00     ' -> OK
L    text='<some non-error rain intensity>' -> OK
M    text='<some non-error Q value>' -> OK
X    text='<some non-error velocity>' -> OK
AY   text='<some non-error per-barrel Q>' -> OK
PASS
```

- [ ] **Step 3: Delete the verifier**

```bash
rm docs/template-analysis/_verify_k10.ps1
```

- [ ] **Step 4: No commit** — verifier is throwaway.

---

## Task 4: Update handoff and close the item

**Files:**
- Modify: `docs/HANDOFF.md` — move the K10 open item to the "known residual, now fixed" column.

- [ ] **Step 1: Edit `docs/HANDOFF.md`**

In §2, find the "New open items — surfaced 2026-11-30 (second pass)" subsection. Change the K10 bullet from `- [ ]` to `- [x]` and append the resolving commit SHA. In the fenced table under "### What was declared complete prior but wasn't — now fully resolved", change the K10 paragraph from "Known residual Excel issue, pre-existing and out of scope" to "Resolved in commit `<SHA>` — K-column rewritten from XLOOKUP + array-add to INDEX/MATCH in `build_golden.py`."

- [ ] **Step 2: Commit the doc update**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/HANDOFF.md
git commit -m "docs(handoff): close K10 fix (commit <SHA>)"
```

---

## Done when

- `K10` in `docs/template_golden.xlsx` evaluates to `10` (E10 fallback) on `CalculateFull()` in desktop Excel 365.
- `L10, M10, X10, AY10` evaluate to non-error values in the same recalc.
- `test_k_column_is_non_array_add_pattern` passes.
- `cd docs/template-analysis && python -m pytest` reports `127 passed, 5 skipped` (or more if other tests added in parallel work).
- Characterization baseline `tests/baseline/engine-baseline.json` is **unchanged** (the K-column fix is template-only; the JS engine never consumed K).
- Handoff reflects closure.

---

## Report rather than work around

If you find any of the following, stop and report — do not paper over:

1. **The new pattern also returns `#NAME?` or `#VALUE!` in Excel 365.** The INDEX/MATCH candidate was pre-verified via COM, but Excel's dependency resolver has corner cases; if yours triggers one, the fix needs rethinking (likely a helper column or dropping self-reference entirely).
2. **A pre-existing pytest fails after the rewrite.** The K column feeds `L, M`, and downstream computations. If something that was green goes red, the semantics changed and the fix is wrong.
3. **The characterization baseline shifts.** This should be impossible — the JS engine does not read K — but if it does, something unexpected was removed from the engine's dependency surface and this is a design conversation, not a one-line patch.
4. **Excel's `Iteration` property is `False` when you run Task 3's verifier.** The user's workbook-level iteration setting may differ from the test environment. If so, the fix still eliminates the `#NAME?`, but users with iteration disabled will see a `#CIRCULAR` instead on the self-referencing `$K$10:$K$98`. Decide with the user: either the fix is acceptable under iteration-enabled only, or the fix needs a non-self-referencing structure (helper column walking the pipe graph top-down).
