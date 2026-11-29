# Spec 7b — Slice A: DATA3 sheet + partialFlowMethod toggle

> **For agentic workers:** Execute as Tasks 2 and 3 of Spec 7b. Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans.

**Goal:** Give the golden template per-shape partial-flow lookup data and
a Config toggle that chooses between `per-shape-lookup` (default) and
`equivalent-d`.

**Architecture:** Task 1 produced two CSVs with the math
(`hds5_chart24_elliptical.csv`, `rectangular_partial_flow.csv`). Task 2
imports those into a new DATA3 sheet in `build_golden.py`. Task 3 appends
one row to `CONFIG_ROWS` and extends the hidden-column tuple. Slice B
later branches STORM DRAIN COMPS formulas on the toggle.

**Tech Stack:** Python 3.11 + openpyxl + pytest. All in
`docs/template-analysis/`.

**Prerequisites verified against live code (2026-11-29):**
- `CONFIG_ROWS` is at `build_golden.py:59-74` and has exactly 3 entries.
  Appending a 4th lands `partialFlowMethod` at row 6 via the existing
  `enumerate(..., start=3)` loop at line 104.
- Helper columns follow the formula `5 + (row_idx - 3)` → E, F, G for the
  three current toggles; a 4th takes column **H** (line 120).
- The hide loop at line 147 is `for col_letter in ("E", "F", "G")` — extend
  to include `"H"`.
- `test_config_offers_no_legacy_hgl_method` asserts `ws["G3"].value == "HEC-22 EGL (d/s crown floor)"`
  and `ws["G4"].value is None` (`test_build_golden.py:148-149`). The H column
  must not disturb those.
- Task 1 CSVs:
  - `hds5_chart24_elliptical.csv` — columns `size, y_over_rise, a_over_afull, r_over_rfull`;
    16 sizes × 100 rows = 1600 data rows + 1 header row.
  - `rectangular_partial_flow.csv` — columns `aspect, y_over_h, a_over_bh, r_over_h`;
    4 aspects × 100 rows = 400 data rows + 1 header row.

**Lookup-key decision (binding — do not re-derive).** The DATA3 lookup
column is `a_ratio` (`A/A_full` for elliptical, `A/(B*H)` for rectangular).
Reasons:
1. `a_ratio` is strictly monotonic in `y/rise` or `y/H` — no discharge-hump
   problem (DATA2's `AR^(2/3)/D^(8/3)` is the one with that complication).
2. Area is what the SDC already uses as the first partial-flow derivation
   (`BC` in STORM DRAIN COMPS); hitting area first and deriving depth and
   R from the same row preserves the existing chain shape.
3. The SDC drives this from Q and Q_full; `Q/Q_full ≈ a_ratio * (r_ratio)^(2/3)` —
   Slice B handles that mapping, but it needs a monotonic key on the DATA3
   side.

**DATA3 sheet layout (binding).** One sheet, two sections separated by a
blank column.

- **Elliptical section** at columns A–D:
  - Row 1 headers: `size`, `y_over_rise`, `a_over_afull`, `r_over_rfull`
  - Rows 2–1601: 16 blocks of 100 rows each, in the order the CSV lists them
    (23x14, 30x19, 34x22, …, 121x77).
  - Block boundaries are implicit — the `size` column is the discriminator.
  - **First row of 23x14 is row 2; last row of 23x14 is row 101.**
  - **First row of 30x19 is row 102; last row of 30x19 is row 201.**
  - For block `k` (1-indexed): first row = `2 + 100*(k-1)`, last row =
    `101 + 100*(k-1)`. Slice B uses this arithmetic.
- **Rectangular section** at columns F–I (column E intentionally blank):
  - Row 1 headers: `aspect`, `y_over_h`, `a_over_bh`, `r_over_h`
  - Rows 2–401: 4 blocks of 100 rows (aspects 1, 2, 3, 4).
  - For aspect `k` (1-indexed, k ∈ {1,2,3,4}): first row = `2 + 100*(k-1)`,
    last row = `101 + 100*(k-1)`.

Named ranges per block are **not** created in this slice; Slice B picks
addressing strategy (likely INDEX/MATCH with two keys).

---

## Task 2: `add_data3_sheet(wb)` in `build_golden.py`

**Files:**
- Modify: `docs/template-analysis/build_golden.py`
- Create: `docs/template-analysis/test_data3_sheet.py`

- [ ] **Step 1: Write the failing test**

Create `docs/template-analysis/test_data3_sheet.py`:

```python
"""Shape and content checks on the DATA3 partial-flow lookup sheet.

Open questions resolved in the Slice A plan:
- The elliptical block uses (size, y_over_rise, a_over_afull, r_over_rfull)
  in columns A-D, rows 2..1601, in the same row order as Task 1's CSV.
- The rectangular block uses (aspect, y_over_h, a_over_bh, r_over_h) in
  columns F-I, rows 2..401; column E is a separator.
- For block k (1-indexed) within a section, first row = 2 + 100*(k-1).
"""
import math

import pytest
from openpyxl import load_workbook

import build_golden


@pytest.fixture(scope="module")
def data3_wb(tmp_path_factory, wip_src):
    out = tmp_path_factory.mktemp("data3") / "golden.xlsx"
    build_golden.main(wip_src, str(out))
    return load_workbook(str(out), data_only=False)


def test_data3_sheet_exists(data3_wb):
    assert "DATA3" in data3_wb.sheetnames


def test_data3_elliptical_headers(data3_wb):
    ws = data3_wb["DATA3"]
    assert ws["A1"].value == "size"
    assert ws["B1"].value == "y_over_rise"
    assert ws["C1"].value == "a_over_afull"
    assert ws["D1"].value == "r_over_rfull"


def test_data3_rectangular_headers(data3_wb):
    ws = data3_wb["DATA3"]
    assert ws["E1"].value in (None, "")  # intentional separator
    assert ws["F1"].value == "aspect"
    assert ws["G1"].value == "y_over_h"
    assert ws["H1"].value == "a_over_bh"
    assert ws["I1"].value == "r_over_h"


def test_data3_elliptical_block_shape(data3_wb):
    ws = data3_wb["DATA3"]
    # 16 ASCE sizes * 100 rows = 1600 data rows, so last data row is 1601.
    assert ws["A2"].value == "23x14"
    assert ws["A101"].value == "23x14"
    assert ws["A102"].value == "30x19"
    assert ws["A1601"].value == "121x77"
    assert ws["A1602"].value in (None, "")  # no overshoot


def test_data3_rectangular_block_shape(data3_wb):
    ws = data3_wb["DATA3"]
    # 4 aspects * 100 rows = 400 data rows, last data row 401.
    assert ws["F2"].value == 1
    assert ws["F101"].value == 1
    assert ws["F102"].value == 2
    assert ws["F401"].value == 4
    assert ws["F402"].value in (None, "")


def test_data3_elliptical_first_row_matches_closed_form(data3_wb):
    """First row (23x14, y/rise=0.01) must reproduce the closed-form area.
    If this fails, the CSV import diverged from Task 1's math."""
    from partial_flow_tables import elliptical_area
    ws = data3_wb["DATA3"]
    span, rise = 23, 14
    a_full = math.pi * span * rise / 4.0
    expected_a = elliptical_area(span, rise, 0.01 * rise) / a_full
    assert ws["B2"].value == pytest.approx(0.01)
    assert ws["C2"].value == pytest.approx(expected_a, rel=1e-5)


def test_data3_rectangular_half_full_is_exactly_half_area(data3_wb):
    """Aspect-1 at y/H=0.5 wets exactly half the area. Pins the import."""
    ws = data3_wb["DATA3"]
    # Aspect-1 block is rows 2-101; y/H=0.5 is the 50th row (row 51).
    assert ws["G51"].value == pytest.approx(0.50)
    assert ws["H51"].value == pytest.approx(0.50, rel=1e-9)


def test_data3_elliptical_last_row_area_is_one(data3_wb):
    """y/rise=1.0 means a_ratio=1.0 by construction. If this is off, the
    import truncated the series or scaled it."""
    ws = data3_wb["DATA3"]
    # 23x14's y/rise=1.0 is row 101.
    assert ws["B101"].value == pytest.approx(1.00)
    assert ws["C101"].value == pytest.approx(1.00, rel=1e-6)


def test_data3_a_ratio_is_monotonic_within_each_elliptical_block(data3_wb):
    """Monotonicity is Slice B's VLOOKUP correctness precondition."""
    ws = data3_wb["DATA3"]
    for block_k in range(1, 17):
        start = 2 + 100 * (block_k - 1)
        prev = -1.0
        for r in range(start, start + 100):
            v = ws.cell(row=r, column=3).value  # column C = a_ratio
            assert v > prev, (
                f"a_ratio non-monotonic in block {block_k} at row {r}: "
                f"prev={prev}, got={v}"
            )
            prev = v
```

- [ ] **Step 2: Run to confirm it fails**

```bash
cd docs/template-analysis && python -m pytest test_data3_sheet.py -q
```
Expected: collection errors citing `add_data3_sheet` not called, or all
tests fail with `"DATA3" not in sheetnames`. Either is fine — the sheet
doesn't exist yet.

- [ ] **Step 3: Implement `add_data3_sheet`**

Add to `docs/template-analysis/build_golden.py`, after `add_config_sheet`
(which ends around line 154):

```python
DATA3_SHEET_NAME = "DATA3"


def add_data3_sheet(wb):
    """Create the DATA3 per-shape partial-flow lookup sheet.

    Elliptical block at A:D (1601 rows), rectangular block at F:I
    (401 rows), column E intentionally blank as separator. Row 1 is
    headers; data starts at row 2. See the Slice A plan for the layout
    contract Slice B depends on.
    """
    import csv
    import os

    from openpyxl.styles import Font

    # Idempotent: rebuild from scratch on every run.
    if DATA3_SHEET_NAME in wb.sheetnames:
        del wb[DATA3_SHEET_NAME]
    ws = wb.create_sheet(DATA3_SHEET_NAME)
    ws.sheet_properties.tabColor = "6B7280"  # slate — "lookup data"
    header_font = Font(bold=True)

    this_dir = os.path.dirname(os.path.abspath(__file__))

    # Elliptical block A:D.
    ell_csv = os.path.join(this_dir, "hds5_chart24_elliptical.csv")
    headers_ell = ["size", "y_over_rise", "a_over_afull", "r_over_rfull"]
    for c, h in enumerate(headers_ell, start=1):
        cell = ws.cell(row=1, column=c, value=h)
        cell.font = header_font
    with open(ell_csv, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for r, row in enumerate(reader, start=2):
            ws.cell(row=r, column=1, value=row["size"])
            ws.cell(row=r, column=2, value=float(row["y_over_rise"]))
            ws.cell(row=r, column=3, value=float(row["a_over_afull"]))
            ws.cell(row=r, column=4, value=float(row["r_over_rfull"]))

    # Rectangular block F:I; column E is a separator.
    rect_csv = os.path.join(this_dir, "rectangular_partial_flow.csv")
    headers_rect = ["aspect", "y_over_h", "a_over_bh", "r_over_h"]
    for c_offset, h in enumerate(headers_rect, start=0):
        cell = ws.cell(row=1, column=6 + c_offset, value=h)
        cell.font = header_font
    with open(rect_csv, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for r, row in enumerate(reader, start=2):
            # "aspect" is written as "1" / "2" / "3" / "4" in the CSV; store
            # it as an int so cell-value comparisons in tests are cleaner.
            aspect_val = int(float(row["aspect"]))
            ws.cell(row=r, column=6, value=aspect_val)
            ws.cell(row=r, column=7, value=float(row["y_over_h"]))
            ws.cell(row=r, column=8, value=float(row["a_over_bh"]))
            ws.cell(row=r, column=9, value=float(row["r_over_h"]))

    # Freeze the header row and set reasonable column widths.
    ws.freeze_panes = "A2"
    for col in ("A", "B", "C", "D", "F", "G", "H", "I"):
        ws.column_dimensions[col].width = 14
```

Then wire it into `main` (near line 845):

```python
def main(src, dst):
    wb = openpyxl.load_workbook(src, keep_vba=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    annotate_equations_sheet(wb)
    wire_hgl_method(wb)
    add_pipe_shape_columns(wb)
    add_data3_sheet(wb)        # <-- NEW: Spec 7b Slice A
    enable_iterative_calculation(wb)
    wb.save(dst)
```

- [ ] **Step 4: Run tests green**

```bash
cd docs/template-analysis && python -m pytest test_data3_sheet.py -q
```
Expected: `9 passed`.

Then the full suite:
```bash
cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5
```
Expected: 109 passed / 5 skipped (100 pre-slice + 9 new).

If `test_data3_elliptical_block_shape` fails with `A1602` non-blank, the
CSV has more than 1600 data rows — likely the Task 1 `_STEPS` tuple was
extended. Check the CSV row count; do not change the test.

If `test_data3_a_ratio_is_monotonic_within_each_elliptical_block` fails,
either the CSV writer dropped a row or Task 1's math changed. Investigate
the CSV; do not loosen the assertion.

- [ ] **Step 5: Commit**

```bash
git add docs/template-analysis/build_golden.py \
        docs/template-analysis/test_data3_sheet.py
git commit -m "feat(7b): add DATA3 per-shape partial-flow lookup sheet to the golden template"
```

---

## Task 3: `partialFlowMethod` toggle

**Files:**
- Modify: `docs/template-analysis/build_golden.py`
- Modify: `docs/template-analysis/test_build_golden.py`

- [ ] **Step 1: Write the failing assertions**

Add these functions to `docs/template-analysis/test_build_golden.py`
(after the existing `test_config_citation_cells_populated`). They share
the module's `config_wb` fixture.

```python
def test_config_offers_partial_flow_method(config_wb):
    """Spec 7b Slice A: a fourth toggle on Config!B6 selects between
    per-shape-lookup (default) and equivalent-d. The default must be
    per-shape-lookup per spec corrections 4 and 5."""
    ws = config_wb["Config"]
    assert ws["A6"].value == "partialFlowMethod", (
        f"expected row-6 label 'partialFlowMethod', got {ws['A6'].value!r}"
    )
    assert ws["B6"].value == "per-shape-lookup", (
        f"default must be 'per-shape-lookup', got {ws['B6'].value!r}. "
        "Equivalent-D depth error is 22-31% high (spec correction 4); the "
        "default is settled."
    )


def test_config_partial_flow_method_helper_column_is_h(config_wb):
    """Helper columns follow `5 + (row_idx - 3)`; row 6 → col 8 = H.
    Both options must land in H3, H4; the hide list must include H."""
    ws = config_wb["Config"]
    assert ws["H3"].value == "per-shape-lookup"
    assert ws["H4"].value == "equivalent-d"
    assert ws["H5"].value in (None, ""), "only two options expected"
    assert ws.column_dimensions["H"].hidden is True, (
        "column H must be hidden alongside E/F/G"
    )


def test_config_partial_flow_method_dropdown_range(config_wb):
    """Dropdown must address exactly its two helper cells, not a trailing
    blank — this is the same bug test_config_offers_no_legacy_hgl_method
    guards for hglMethod."""
    ws = config_wb["Config"]
    pf_dvs = [
        dv for dv in ws.data_validations.dataValidation
        if dv.type == "list" and any(str(r).strip() == "B6" for r in dv.sqref.ranges)
    ]
    assert len(pf_dvs) == 1, f"expected exactly one list DV on B6, got {len(pf_dvs)}"
    assert pf_dvs[0].formula1 == "=$H$3:$H$4", (
        f"partialFlowMethod dropdown range should be =$H$3:$H$4, got "
        f"{pf_dvs[0].formula1!r}"
    )


def test_config_partial_flow_method_named_range(config_wb):
    """Spec 3 import contract reads values via the toggle's named range.
    Without it, the calculator would have to pin Config!B6 directly."""
    assert "partialFlowMethod" in config_wb.defined_names
    nr = config_wb.defined_names["partialFlowMethod"]
    assert "Config!$B$6" in nr.attr_text, (
        f"partialFlowMethod named range should point at Config!$B$6, got "
        f"{nr.attr_text!r}"
    )


def test_config_partial_flow_method_citation_mentions_legacy_reproduction(config_wb):
    """Config!C6 must state equivalent-d exists only to reproduce prior
    submittals — so a reviewer can tell at a glance the two options are
    not equivalent options, one is a legacy footgun."""
    ws = config_wb["Config"]
    text = ws["C6"].value or ""
    low = text.lower()
    assert "per-shape-lookup" in low or "per-shape" in low, (
        "citation must name per-shape-lookup"
    )
    assert "equivalent-d" in low or "equivalent d" in low, (
        "citation must name equivalent-d"
    )
    assert "reproduc" in low or "legacy" in low or "prior" in low, (
        f"citation must say equivalent-d exists only to reproduce a prior "
        f"submittal; got: {text!r}"
    )
```

- [ ] **Step 2: Run to confirm all five fail**

```bash
cd docs/template-analysis && python -m pytest test_build_golden.py -q -k "partial_flow_method"
```
Expected: `5 failed`. Each one should fail with a reasonable error (row-6
label is `None`, etc.), not a crash.

- [ ] **Step 3: Extend `CONFIG_ROWS`**

In `docs/template-analysis/build_golden.py`, replace the `CONFIG_ROWS`
tuple with:

```python
CONFIG_ROWS = (
    # (name,                    default,                               list_options,                                                               citation)
    ("junctionAngleRule",       "smaller-loss",                       ("smaller-loss", "larger-loss"),
     'MDSHA Drainage Manual Ch. 5 "Storm Drain Systems" (Sept 2023); MCDOT §4.3.2.3 (June 2014). '
     'PG County SWM Ch. 8 p. 8-27 (Sept 30 2014) states the opposite rule - set to "larger-loss" '
     'for PG-reviewed projects. The WIP template\'s prior default behavior matches "larger-loss"; '
     'the golden default is "smaller-loss" (MDSHA primary source).'),
    ("hglCrownCeilingRule",     "crown-plus-1ft",                     ("crown-plus-1ft", "rim-only"),
     'MCDOT §4.3.1: HGL ≤ Crown + 1 ft AND HGL ≤ Rim − 1 ft. '
     'PG C I-2 caps only at Rim − 12" (no explicit crown ceiling) - '
     'set to "rim-only" for PG-reviewed projects.'),
    ("hglMethod",               "HEC-22 EGL (d/s crown floor)",       ("HEC-22 EGL (d/s crown floor)",),
     "HTML calculator toggle landed 2026-11-09; Spec 6 (commit 898504d) removed the "
     "legacy both-end crown floor method, so HEC-22 is now the only value. The cell and "
     "its named range are retained because the Spec 3 import contract reads Config!B5."),
    ("partialFlowMethod",       "per-shape-lookup",                   ("per-shape-lookup", "equivalent-d"),
     "Spec 7b: per-shape-lookup is the default and the only defensible choice for "
     "anything depth-dependent (reported y, d/D, freeboard, the HGL walk that consumes "
     "depth). equivalent-d overstates elliptical depth by 22-31% and understates "
     "rectangular area by 22-25% — it exists only to reproduce output from a prior "
     "submittal and must not be selected for new design work."),
)
```

- [ ] **Step 4: Extend the hidden-column tuple**

Also in `build_golden.py`, around line 147, change:

```python
    # Hide helper columns E-G.
    for col_letter in ("E", "F", "G"):
        ws.column_dimensions[col_letter].hidden = True
```

to:

```python
    # Hide helper columns E-G-H (one per toggle; count derived from
    # CONFIG_ROWS so adding a fifth toggle in the future adds I without
    # a separate edit here).
    for i in range(len(CONFIG_ROWS)):
        col_letter = openpyxl.utils.get_column_letter(5 + i)  # E=5, F=6, G=7, H=8, ...
        ws.column_dimensions[col_letter].hidden = True
```

Also update the stale-defined-name drop list at line 83 to include the new
name, so idempotency holds when the builder is re-run:

```python
    for name in ("junctionAngleRule", "hglCrownCeilingRule", "hglMethod", "partialFlowMethod"):
        if name in wb.defined_names:
            del wb.defined_names[name]
```

- [ ] **Step 5: Run the five new tests + the legacy guard**

```bash
cd docs/template-analysis && python -m pytest test_build_golden.py -q -k "partial_flow_method or offers_no_legacy_hgl_method"
```
Expected: `6 passed` — the five new ones, plus the pre-existing legacy
guard still passing (G3/G4 unchanged, H didn't take over G's column).

Then the full suite:
```bash
cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5
```
Expected: 114 passed / 5 skipped (109 after Task 2 + 5 new here).

If `test_config_offers_no_legacy_hgl_method` is now red, the column-index
math drifted and `H3` overwrote `G3`. Reread Step 4.

- [ ] **Step 6: Commit**

```bash
git add docs/template-analysis/build_golden.py \
        docs/template-analysis/test_build_golden.py
git commit -m "feat(7b): add partialFlowMethod Config toggle (per-shape-lookup default)"
```

---

## Done when

- `cd docs/template-analysis && python -m pytest -q 2>&1 | tail -5` → 114 passed / 5 skipped.
- `test_data3_sheet.py` has 9 passing tests.
- `test_build_golden.py::test_config_offers_partial_flow_method` and the
  four sibling partial-flow tests pass.
- `test_build_golden.py::test_config_offers_no_legacy_hgl_method` still
  passes (regression gate for column-index math).
- Branch `feature/spec7b-per-shape-partial-flow` has two new commits on
  top of Task 8.

Then start Slice B at
`docs/superpowers/plans/2026-11-29-spec7b-slice-b-sdc-formulas.md`.
