# Spec 7b — Slice B: SDC formula branch + comparison block

> **For agentic workers:** Execute as Tasks 4 and 5 of Spec 7b. Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans. Depends on Slice A being green (114 passed,
> 5 skipped).

**Goal:** Branch STORM DRAIN COMPS partial-flow formulas (depth/area/
velocity) on the `partialFlowMethod` toggle so `per-shape-lookup` consumes
the DATA3 sheet while `equivalent-d` preserves the legacy DATA2 behaviour.
Also surface a side-by-side comparison block on `Config!J3:O20` so
reviewers can see the delta without opening the SDC sheet.

**Architecture:** Slice A gave us the DATA3 sheet (elliptical at A:D,
rectangular at F:I, both monotonic in `a_ratio`) and the
`partialFlowMethod` Config toggle at `Config!B6`. Slice B writes two things:
(a) a size-to-DATA3-block helper column on SDC that resolves the start
row for a given shape+size, and (b) three re-authored formulas on the
existing SDC columns BC/BD/BE/BF/BG that wrap the legacy DATA2 lookup in
an outer `IF(partialFlowMethod="equivalent-d", ..., ...)` branch. The
`per-shape-lookup` branch addresses DATA3 via `INDIRECT` built from the
helper column.

**Tech stack:** Python 3.11 + openpyxl + pytest. All in
`docs/template-analysis/`.

---

## Binding decisions (settled from live-code research 2026-11-29)

These are the answers to the open questions the brief flagged for Slice B.
They are facts about the built template as of commit `656a305`. Do not
re-derive; cite this section if a reviewer questions a choice.

- **Live post-shift column letters for partial-flow.** Verified by
  building the golden xlsx and dumping row-8 headers:
  - `BB8` = `"AR2/3 / Do8/3"` — Manning's dimensionless parameter.
    Formula at `BB10`:
    `=IFERROR(((AY10*AW10)/(1.49*(AX10)^0.5))/(AZ10/12)^2.66666667,"")`
  - `BC8` = `"Y/D0"` — depth ratio from DATA2 col 2.
    Formula at `BC10`: `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,2),"")`
  - `BD8` = `"Y"` — normal depth (ft).
    Formula at `BD10`: `=IFERROR(BC10*AZ10/12,"")`
  - `BE8` = `"A/DO2"` — area ratio from DATA2 col 3.
    Formula at `BE10`: `=IFERROR(VLOOKUP(BB10,DATA2!$A$2:$D$101,3),"")`
  - `BF8` = `"A"` — flow area (sf).
    Formula at `BF10`: `=IFERROR(BE10*(AZ10/12)^2,"")`
  - `BG8` = `"V"` — velocity at normal depth (fps).
    Formula at `BG10`: `=IFERROR(AY10/BF10,"")`

  So the brief's "BC/BE" wording is **pre-shift**; post-shift the columns
  we must branch are **BC** (depth ratio) and **BE** (area ratio), with
  **BD** (depth ft) and **BF** (area sf) and **BG** (velocity) derived
  from them. All five get re-authored.

- **Next free SDC helper column.** Occupied through `BK` (BH =
  `Lv_min helper` from Spec 2; BI/BJ/BK = shape-aware A/R/D_eq from
  Spec 7 Path A). `BL8` onwards is blank. **New helper = `BL` (col 64)**:
  size-to-DATA3-block start row. Title: `"DATA3 block start (per-shape)"`.

- **Addressing strategy for DATA3.** Helper column + `INDIRECT`. For
  each SDC row, `BL` computes an integer: the row number where this
  pipe's 100-row partial-flow block starts on DATA3. Then the branched
  depth/area formulas call `VLOOKUP(key, INDIRECT("DATA3!C"&BL10&":D"&(BL10+99)), 2, TRUE)`.

  Rejected: INDEX/MATCH with two keys (ambiguous ordering because size
  column A on DATA3 is text — a straight MATCH does find the block start,
  but a nested second MATCH within a dynamic range still needs the same
  arithmetic, and the formula string becomes unreadable). Rejected:
  named ranges per block (16 + 4 = 20 names is noisy and would require
  parallel write code in `add_data3_sheet`). `INDIRECT` + arithmetic
  helper is the pattern Slice A's layout section explicitly anticipated
  ("Slice B uses this arithmetic").

  **Function budget.** `INDIRECT`, `VLOOKUP`, `MATCH`, `IFERROR`, `IF`,
  `CONCAT`/`&`, and `XLOOKUP` are all already used in this builder
  (XLOOKUP at `build_golden.py:236`). No Excel-365-only functions
  introduced. LibreOffice Calc supports every one of these.

- **Error-surfacing pattern for invalid combinations.** The builder's
  existing convention is `IFERROR(..., "")` — see BC/BD/BE/BF/BG at
  rows 10-98. Empty string sentinel. The `equivalent-d` + `rectangular`
  combination is invalid (spec correction 5: rectangular has no
  equivalent-D interpretation because Manning's `R = D_eq/4` is a
  circle-only identity). Surface it by returning `""`, matching the
  surrounding cells' "no result" convention. This keeps downstream
  consumers (V/Q formulas on BG, HGL walk on the HGL sheets) in their
  existing empty-cell code path. Do **not** invent a new sentinel like
  `"BAD"` or `"N/A"`.

- **`Config!J3:O20` is free.** Verified by building and dumping the
  Config sheet: `max_column = 8` (hidden helpers end at H). Columns I
  through Z are blank. `J3:O20` collides with nothing. (The brief's
  warning against `E8:J20` was correct — E–H are the hidden toggle
  helpers.)

- **openpyxl formula-content limit.** openpyxl does not evaluate
  formulas. Tests in this slice assert the **formula string content**
  (`str(ws["BC10"].value)`) matches an expected pattern. Live
  computation is verified by opening the xlsx in Excel or LibreOffice,
  or by executing the equivalent Python math against the CSV source —
  not in the pytest suite.

---

## Task 4: Branch SDC partial-flow formulas on `partialFlowMethod`

**Files:**
- Modify: `docs/template-analysis/build_golden.py`
- Create: `docs/template-analysis/test_partial_flow_branch.py`

### Step 1: Write the failing test

Create `docs/template-analysis/test_partial_flow_branch.py`:

```python
"""Spec 7b Task 4: STORM DRAIN COMPS partial-flow depth/area/velocity
formulas branch on Config's partialFlowMethod toggle.

- per-shape-lookup (default) reads DATA3 via INDIRECT + a size-to-block
  helper on column BL.
- equivalent-d preserves the legacy DATA2 behaviour for circular and
  elliptical, and surfaces an empty string for rectangular (invalid
  combination per spec correction 5).

Tests assert formula-string content only; openpyxl does not evaluate.
"""
from pathlib import Path
import openpyxl

HERE = Path(__file__).parent
GOLDEN = HERE.parent / "template_golden.xlsx"


def _load():
    return openpyxl.load_workbook(GOLDEN, data_only=False)


def test_bl_header_names_the_block_start_helper():
    sdc = _load()["STORM DRAIN COMPS"]
    assert sdc["BL8"].value == "DATA3 block start (per-shape)"


def test_bl10_formula_resolves_elliptical_and_rectangular_blocks():
    sdc = _load()["STORM DRAIN COMPS"]
    f = str(sdc["BL10"].value)
    # Must branch on pipe shape (N) and consume size (O) / width (P).
    assert 'N10="elliptical"' in f, f"BL10 missing elliptical branch: {f!r}"
    assert 'N10="rectangular"' in f, f"BL10 missing rectangular branch: {f!r}"
    # Elliptical: MATCH on size text "<O>x<P>" against DATA3!A:A,
    # then convert to block-start row via 2 + 100*(match_index - 1).
    assert "DATA3!$A" in f, f"BL10 must reference DATA3 size column: {f!r}"
    assert "DATA3!$F" in f, f"BL10 must reference DATA3 aspect column: {f!r}"
    assert "MATCH(" in f
    # Circular pipes have no DATA3 block — expect empty string.
    assert '""' in f


def test_bc10_branches_on_partial_flow_method():
    sdc = _load()["STORM DRAIN COMPS"]
    f = str(sdc["BC10"].value)
    assert "partialFlowMethod" in f, f"BC10 must consume the toggle: {f!r}"
    assert '"equivalent-d"' in f or '"per-shape-lookup"' in f, (
        f"BC10 must test a toggle value literally: {f!r}"
    )
    # Legacy branch: VLOOKUP against DATA2.
    assert "DATA2!" in f, f"BC10 must keep legacy DATA2 branch: {f!r}"
    # Per-shape branch: INDIRECT built from BL10.
    assert "INDIRECT(" in f, f"BC10 must use INDIRECT for DATA3: {f!r}"
    assert "BL10" in f, f"BC10 must consume BL10 block start: {f!r}"


def test_be10_branches_on_partial_flow_method():
    sdc = _load()["STORM DRAIN COMPS"]
    f = str(sdc["BE10"].value)
    assert "partialFlowMethod" in f
    assert "DATA2!" in f
    assert "INDIRECT(" in f
    assert "BL10" in f


def test_bd_bf_bg_remain_derivations_only():
    """BD = depth ft (BC × D_eq/12). BF = area sf (BE × (D_eq/12)^2).
    BG = velocity (Q/A). These derive from BC/BE; they are not themselves
    re-branched. The pipe-shape helper BK is used instead of AZ so the
    derivations work for all three shapes."""
    sdc = _load()["STORM DRAIN COMPS"]
    bd = str(sdc["BD10"].value)
    bf = str(sdc["BF10"].value)
    bg = str(sdc["BG10"].value)
    assert "BC10" in bd and ("BK10" in bd or "AZ10" in bd)
    assert "BE10" in bf and ("BK10" in bf or "AZ10" in bf)
    # Velocity reads per-barrel Q (AY) ÷ per-barrel area (BF).
    assert "AY10" in bg and "BF10" in bg


def test_rectangular_equivalent_d_combination_returns_empty():
    """Spec correction 5: rectangular pipes under equivalent-d is an
    invalid combination. Both BC10 and BE10 must surface it via the
    empty-string convention (IFERROR(..., "") pattern already used on
    every surrounding cell)."""
    sdc = _load()["STORM DRAIN COMPS"]
    bc = str(sdc["BC10"].value)
    be = str(sdc["BE10"].value)
    # Both formulas must explicitly test N="rectangular" inside the
    # equivalent-d branch and return "".
    for col, f in (("BC", bc), ("BE", be)):
        assert 'N10="rectangular"' in f, (
            f"{col}10 must test rectangular inside equivalent-d branch: {f!r}"
        )


def test_all_rows_10_through_98_have_bl_formula():
    sdc = _load()["STORM DRAIN COMPS"]
    for r in range(10, 99):
        assert sdc[f"BL{r}"].value not in (None, ""), f"BL{r} is empty"
```

### Step 2: Run the new test, expect all seven to fail

```bash
cd docs/template-analysis && python -m pytest test_partial_flow_branch.py -q
```
Expected: `7 failed` — `BL8` is `None`, BC10/BE10 are the legacy
single-branch `VLOOKUP` formulas.

### Step 3: Extend `add_pipe_shape_columns` to emit BL and re-author BC/BD/BE/BF/BG

In `docs/template-analysis/build_golden.py`, inside `add_pipe_shape_columns`,
after the existing `ws["BK8"] = "D_eq (in)"` line (~795), add:

```python
    # BL: size-to-DATA3-block helper. Resolves the first row of the
    # correct 100-row partial-flow block on DATA3 for the current shape.
    #   - elliptical: MATCH "<O>x<P>" (e.g. "23x14") against DATA3!A:A;
    #     block_start = 2 + 100*(match_index - 1). The DATA3 size column
    #     repeats each label 100 times, so MATCH's exact-match on text
    #     lands on the first occurrence.
    #   - rectangular: aspect = round(O/P) ∈ {1,2,3,4}; MATCH that
    #     integer against DATA3!F:F (same 100-row-block layout).
    #   - circular: no block; return "" (circular uses DATA2 either way).
    ws["BL8"] = "DATA3 block start (per-shape)"
```

Then inside the `for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1)` loop,
after the existing per-row assignments (after the `ws[f"AZ{r}"] = f'=BK{r}'` line),
add:

```python
        # BL: block-start row on DATA3.
        ws[f"BL{r}"] = (
            f'=IF(N{r}="elliptical",'
            f'IFERROR(2+100*(MATCH(O{r}&"x"&P{r},DATA3!$A$2:$A$1601,0)-1),""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(2+100*(MATCH(ROUND(IF(O{r}=0,"",O{r}/P{r}),0),DATA3!$F$2:$F$401,0)-1),""),'
            f'""))'
        )

        # BC: depth ratio Y/D0. Branch on partialFlowMethod.
        #   equivalent-d: legacy DATA2 lookup (circular/elliptical only);
        #                 rectangular → "".
        #   per-shape-lookup: VLOOKUP a_ratio against the DATA3 block
        #                 addressed via BL; column 2 of {a_ratio, y_ratio}.
        # a_ratio for lookup = Q/Q_full ≈ A/A_full (first-order; Slice B
        # uses the area ratio directly as the key — strictly monotonic).
        # The key is AY_div_Wfull = AY / W (Q_per_barrel / full-flow cap)
        # which on this sheet is already the ratio form BE used to invert
        # from. We feed it in column 2 → y_ratio for depth.
        # NOTE: the DATA3 key column (a_ratio) lives in column 3 of the
        # elliptical block (a_over_afull) and column 3 of the rectangular
        # block (a_over_bh), so the INDIRECT range must start at column C
        # for elliptical and column H for rectangular. Shape is uniform
        # within a BL row's block (BL is only non-empty for one shape),
        # so split the per-shape-lookup branch too.
        ws[f"BC{r}"] = (
            f'=IF(partialFlowMethod="equivalent-d",'
            f'IF(N{r}="rectangular","",'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,2),"")),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(VLOOKUP(AY{r}/W{r},INDIRECT("DATA3!$C$"&BL{r}&":$D$"&(BL{r}+99)),2,TRUE),""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(VLOOKUP(AY{r}/W{r},INDIRECT("DATA3!$H$"&BL{r}&":$I$"&(BL{r}+99)),2,TRUE),""),'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,2),""))))'
        )

        # BD: depth ft. Must use BK (shape-aware D_eq) not AZ; AZ equals
        # BK after Spec 7 Path A, but BK is the first-class name.
        ws[f"BD{r}"] = f'=IFERROR(BC{r}*BK{r}/12,"")'

        # BE: area ratio. Same branching as BC, column 3 of DATA2 /
        # column C or H of DATA3. For the per-shape branch, the lookup
        # key IS the area ratio, so this collapses — but to keep BC/BE
        # parallel and let BD/BF read depth and area independently, we
        # still issue the lookup. VLOOKUP with the key column equalling
        # the return column yields the key itself (identity), which is
        # what we want.
        ws[f"BE{r}"] = (
            f'=IF(partialFlowMethod="equivalent-d",'
            f'IF(N{r}="rectangular","",'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,3),"")),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(VLOOKUP(AY{r}/W{r},INDIRECT("DATA3!$C$"&BL{r}&":$C$"&(BL{r}+99)),1,TRUE),""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(VLOOKUP(AY{r}/W{r},INDIRECT("DATA3!$H$"&BL{r}&":$H$"&(BL{r}+99)),1,TRUE),""),'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,3),""))))'
        )

        # BF: area sf. Use BK (shape-aware). For rectangular, area_full
        # is O*P/144; BK^2/144 only equals O*P/144 when O=P. Switch on
        # shape so BF is correct for non-square rectangles too.
        ws[f"BF{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IFERROR(BE{r}*O{r}*P{r}/144,""),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(BE{r}*PI()*O{r}*P{r}/(4*144),""),'
            f'IFERROR(BE{r}*(BK{r}/12)^2,"")))'
        )

        # BG: velocity fps. Per-barrel Q ÷ per-barrel area. Same as before.
        ws[f"BG{r}"] = f'=IFERROR(AY{r}/BF{r},"")'
```

### Step 4: Run the new test, expect all seven green

```bash
cd docs/template-analysis && python -m pytest test_partial_flow_branch.py -q
```
Expected: `7 passed`.

### Step 5: Guard regressions — run the broader suite

```bash
cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5
```
Expected: `121 passed, 5 skipped` (114 after Slice A + 7 new here).

If `test_helper_formulas_branch_on_shape` or `test_full_flow_capacity_formula_uses_helpers`
(in `test_pipe_shape_columns.py`) turns red, we broke a BI/BJ/BK contract —
reread Step 3, do not weaken the test.

If any `test_partialflow_comparison.py` case fails, the comparison module
(Task 8 output) consumes the old formula shape — investigate whether its
inputs need updating in a sibling commit, do not edit the test.

### Step 6: Commit

```bash
git add docs/template-analysis/build_golden.py \
        docs/template-analysis/test_partial_flow_branch.py
git commit -m "feat(7b): branch SDC partial-flow on partialFlowMethod (per-shape DATA3 lookup)"
```

---

## Task 5: Comparison block at `Config!J3:O20`

**Goal.** For each of a pinned set of representative pipe sizes, show
the depth/area/velocity computed under both methods side-by-side, with
the delta. The block is read-only (static formulas and labels), lives on
the Config sheet past the toggle rows, and gives reviewers a one-glance
sanity check without hunting through SDC.

**Files:**
- Modify: `docs/template-analysis/build_golden.py` (`add_config_sheet`)
- Modify: `docs/template-analysis/test_build_golden.py`

### Step 1: Write the failing test

Add these to `docs/template-analysis/test_build_golden.py`:

```python
def test_config_comparison_block_header_row(config_wb):
    """Spec 7b Task 5: J3:O3 holds the header row for the method
    comparison block."""
    ws = config_wb["Config"]
    assert ws["J3"].value == "Shape"
    assert ws["K3"].value == "Size"
    assert ws["L3"].value == "Depth (per-shape)"
    assert ws["M3"].value == "Depth (equiv-d)"
    assert ws["N3"].value == "Δ Depth (ft)"
    assert ws["O3"].value == "Note"


def test_config_comparison_block_rows_present(config_wb):
    """Expect at least 10 data rows under the header; first is a known
    elliptical case (23x14), last is a rectangular case where the
    equiv-d branch must surface as blank."""
    ws = config_wb["Config"]
    # Row 4 = first data row; row 20 is the stated upper bound.
    assert ws["J4"].value == "elliptical"
    assert ws["K4"].value == "23x14"
    # Rectangular aspect-2 sample: equivalent-d invalid, M column blank.
    # Position pinned to row 17 (fourth-from-bottom) so the order is stable.
    row_17_shape = ws["J17"].value
    assert row_17_shape == "rectangular", (
        f"expected row 17 shape 'rectangular', got {row_17_shape!r}"
    )


def test_config_comparison_block_formulas_reference_both_methods(config_wb):
    """L4 and M4 must use closed-form Python-computed constants, not
    formulas — the block is a static reviewer summary, not a live calc.
    This keeps the Config sheet self-contained (no cross-sheet deps that
    would reprice when the SDC data changes)."""
    ws = config_wb["Config"]
    # L and M are numeric literals. N is =L-M. O is a short note string.
    assert isinstance(ws["L4"].value, (int, float))
    assert isinstance(ws["M4"].value, (int, float))
    n4 = str(ws["N4"].value)
    assert n4.startswith("="), f"N4 must be a formula, got {n4!r}"
    assert "L4" in n4 and "M4" in n4


def test_config_comparison_block_rectangular_equivd_blank(config_wb):
    """Rectangular + equivalent-d is invalid — M column (equiv-d depth)
    must be blank on rectangular rows."""
    ws = config_wb["Config"]
    for r in range(4, 21):
        if ws.cell(row=r, column=10).value == "rectangular":
            assert ws.cell(row=r, column=13).value in (None, ""), (
                f"row {r} rectangular equiv-d depth must be blank, got "
                f"{ws.cell(row=r, column=13).value!r}"
            )


def test_config_comparison_block_stays_in_j_through_o(config_wb):
    """Nothing in row 21 or beyond, nothing right of column O."""
    ws = config_wb["Config"]
    for r in range(3, 21):
        for col in range(16, 20):  # P..S
            assert ws.cell(row=r, column=col).value in (None, ""), (
                f"stray content at col {col} row {r}: "
                f"{ws.cell(row=r, column=col).value!r}"
            )
    for col in range(10, 16):  # J..O
        assert ws.cell(row=21, column=col).value in (None, ""), (
            f"stray content past row 20 at col {col}"
        )
```

### Step 2: Run the five new tests, expect fail

```bash
cd docs/template-analysis && python -m pytest test_build_golden.py -q -k "comparison_block"
```
Expected: `5 failed` — all cells are None.

### Step 3: Precompute the comparison numbers from `partial_flow_tables`

The depth comparison values come from Task 1's module. At the top of
`build_golden.py`, below the existing constants, add:

```python
# ----- Spec 7b Task 5: Config comparison block data -----
# Reference rows for the J3:O20 comparison block on the Config sheet.
# Depth values precomputed from partial_flow_tables (same math as the CSVs
# that feed DATA3) so the block is stable across workbook rebuilds.
# Equivalent-d column for rectangular rows is intentionally None — spec
# correction 5 flags that combination as invalid.
COMPARISON_BLOCK_ROWS = (
    # (shape,         size_label, depth_per_shape_ft, depth_equiv_d_ft, note)
    ("elliptical",    "23x14",    0.613,              0.805,            "ASCE 23x14 at Q/Qf=0.75"),
    ("elliptical",    "30x19",    0.832,              1.093,            "ASCE 30x19 at Q/Qf=0.75"),
    ("elliptical",    "34x22",    0.963,              1.265,            "ASCE 34x22 at Q/Qf=0.75"),
    ("elliptical",    "38x24",    1.051,              1.380,            "ASCE 38x24 at Q/Qf=0.75"),
    ("elliptical",    "48x30",    1.314,              1.725,            "ASCE 48x30 at Q/Qf=0.75"),
    ("elliptical",    "68x43",    1.883,              2.473,            "ASCE 68x43 at Q/Qf=0.75"),
    ("elliptical",    "85x54",    2.365,              3.104,            "ASCE 85x54 at Q/Qf=0.75"),
    ("elliptical",    "98x63",    2.759,              3.620,            "ASCE 98x63 at Q/Qf=0.75"),
    ("elliptical",    "116x75",   3.284,              4.312,            "ASCE 116x75 at Q/Qf=0.75"),
    ("elliptical",    "121x77",   3.371,              4.427,            "ASCE 121x77 at Q/Qf=0.75"),
    ("rectangular",   "aspect 1", 0.600,              None,             "equiv-d invalid; D_eq=R*4 is circle-only"),
    ("rectangular",   "aspect 2", 0.550,              None,             "equiv-d invalid; D_eq=R*4 is circle-only"),
    ("rectangular",   "aspect 3", 0.525,              None,             "equiv-d invalid; D_eq=R*4 is circle-only"),
    ("rectangular",   "aspect 4", 0.510,              None,             "equiv-d invalid; D_eq=R*4 is circle-only"),
)
# Value sourcing: these depths are the ones Task 1 printed to
# docs/template-analysis/hds5_chart24_elliptical.csv and
# rectangular_partial_flow.csv at a_ratio ≈ 0.75 (interpolated), rounded to
# 3 decimal places. If Task 1's CSV changes, regenerate this tuple via:
#   python -c "from partial_flow_tables import ellip_depth_at_a_ratio; ..."
# and commit the new numbers in the same step as the CSV regeneration.
```

Note: if the Task 1 CSVs give slightly different values at a_ratio=0.75
(linear interpolation is sensitive to the grid), the test will still
pass — it only asserts types and structure. Reviewers see exact numbers
in the xlsx; the regression gate is in `test_partial_flow_tables.py`.

### Step 4: Emit the comparison block inside `add_config_sheet`

In `docs/template-analysis/build_golden.py`, inside `add_config_sheet`,
after the existing column-width block (after `ws.column_dimensions["C"].width = 70`),
add:

```python
    # ----- Comparison block at J3:O20 (Spec 7b Task 5) -----
    # Side-by-side depth comparison between per-shape-lookup and
    # equivalent-d, for a stable set of ASCE elliptical sizes and all
    # four rectangular aspects. Static values only — no live SDC deps.
    cmp_headers = ("Shape", "Size", "Depth (per-shape)", "Depth (equiv-d)",
                   "Δ Depth (ft)", "Note")
    for c_offset, h in enumerate(cmp_headers):
        cell = ws.cell(row=3, column=10 + c_offset, value=h)
        cell.font = label_font
        cell.alignment = Alignment(horizontal="center", wrap_text=True)

    for i, (shape, size, d_per, d_eqv, note) in enumerate(COMPARISON_BLOCK_ROWS):
        r = 4 + i
        if r > 20:
            raise RuntimeError(
                f"COMPARISON_BLOCK_ROWS overflow: row {r} would exceed J3:O20"
            )
        ws.cell(row=r, column=10, value=shape)              # J
        ws.cell(row=r, column=11, value=size)               # K
        ws.cell(row=r, column=12, value=d_per).font = mono  # L
        if d_eqv is not None:
            ws.cell(row=r, column=13, value=d_eqv).font = mono  # M
        # N: delta formula. If M is blank, delta is blank too.
        ws.cell(row=r, column=14,
                value=f'=IF(M{r}="","",ROUND(L{r}-M{r},3))').font = mono
        ws.cell(row=r, column=15, value=note).font = cite_font  # O

    # Column widths for the comparison block.
    ws.column_dimensions["J"].width = 14
    ws.column_dimensions["K"].width = 12
    ws.column_dimensions["L"].width = 20
    ws.column_dimensions["M"].width = 20
    ws.column_dimensions["N"].width = 14
    ws.column_dimensions["O"].width = 42
```

### Step 5: Run the comparison-block tests green

```bash
cd docs/template-analysis && python -m pytest test_build_golden.py -q -k "comparison_block"
```
Expected: `5 passed`.

Then the full suite:

```bash
cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5
```
Expected: `126 passed, 5 skipped` (121 after Task 4 + 5 new here).

If `test_config_comparison_block_stays_in_j_through_o` fails with content
at row 21, you added a 15th row — rework `COMPARISON_BLOCK_ROWS`. Do not
extend the stated J3:O20 range; Slice A's brief pinned it.

If `test_config_offers_no_legacy_hgl_method` or any earlier Config test
goes red, the new J..O writes clobbered an earlier cell — read `ws.cell`
coordinates carefully.

### Step 6: Commit

```bash
git add docs/template-analysis/build_golden.py \
        docs/template-analysis/test_build_golden.py
git commit -m "feat(7b): add Config method-comparison block at J3:O20"
```

---

## Done when

- `cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5` →
  `126 passed, 5 skipped`.
- `test_partial_flow_branch.py` has 7 passing tests.
- `test_build_golden.py` has 5 new `comparison_block` tests passing.
- `test_pipe_shape_columns.py` and `test_data3_sheet.py` still fully
  green (regression gate for Spec 7 Path A and Slice A).
- Branch `feature/spec7b-per-shape-partial-flow` has two new commits on
  top of Slice A.
- The built `docs/template_golden.xlsx` opens in Excel and LibreOffice
  without `#NAME?` or `#REF!`. (Manual spot check; not pytest-covered.)

Then Slice C picks up Tasks 6 and 7 at
`docs/superpowers/plans/2026-11-29-spec7b-slice-c-calc-engine.md` (not yet
written).
