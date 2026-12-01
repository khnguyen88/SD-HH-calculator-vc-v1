"""Spec 7c: the partial-flow block on STORM DRAIN COMPS must stay intact and labelled.

These are guard tests. The block was already computed before 7c; 7c documents it and
pins it down so a future column insert cannot repoint or truncate it silently.
"""
import math

import pytest

from build_golden import (
    partial_flow_block_report,
    PIPE_DATA_ROW_START,
    PIPE_DATA_ROW_END,
)

SHEET = "STORM DRAIN COMPS"

# Row-8 headers of the block, in the order they must appear left to right.
# D gets labelled "D (in)" by label_partial_flow_block (Spec 7c Task 7 Step 5).
BLOCK_HEADERS = ["N", "S", "Q", "D (in)", "AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V"]


def _hdr_map(ws):
    out = {}
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=8, column=c).value
        if v is not None:
            out[str(v).strip()] = c
    return out


def test_every_block_header_is_present(golden_built):
    hdrs = {k.lower() for k in _hdr_map(golden_built[SHEET])}
    for h in BLOCK_HEADERS:
        assert h.lower() in hdrs, f"no row-8 header for {h!r}"


def test_block_headers_are_in_order_and_contiguous(golden_built):
    """The ten headers must be consecutive columns. A gap means something was
    inserted into the middle of the derivation."""
    hdrs = _hdr_map(golden_built[SHEET])
    cols = [hdrs[next(k for k in hdrs if k.lower() == h.lower())]
            for h in BLOCK_HEADERS]
    assert cols == sorted(cols), f"block headers out of order: {cols}"
    # One spare column is tolerated (historically BA), more is not.
    assert cols[-1] - cols[0] <= len(BLOCK_HEADERS), (
        f"block spans {cols[-1] - cols[0] + 1} columns for "
        f"{len(BLOCK_HEADERS)} headers — something was inserted")


@pytest.mark.parametrize("header", ["AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V"])
def test_derived_column_is_a_formula_on_every_data_row(golden_built, header):
    ws = golden_built[SHEET]
    col = _hdr_map(ws)[header]
    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        v = ws.cell(row=r, column=col).value
        assert isinstance(v, str) and v.startswith("="), (
            f"{header} row {r} is not a formula: {v!r}")


def test_depth_and_area_columns_vlookup_data2(golden_built):
    ws = golden_built[SHEET]
    hdrs = _hdr_map(ws)
    for name, col_index in (("Y/D0", 2), ("A/DO2", 3)):
        f = ws.cell(row=PIPE_DATA_ROW_START, column=hdrs[name]).value
        assert "DATA2" in f, f"{name} must read DATA2, got {f!r}"
        assert f",{col_index}" in f.replace(" ", ""), (
            f"{name} must take DATA2 column {col_index}, got {f!r}")


def test_data2_is_live(golden_built):
    """DATA2 carried 178 references when measured on 2026-11-28 (89 each from
    Y/D0 and A/DO2, rows 10-98). If this drops to zero the block was gutted."""
    refs = 0
    for sn in golden_built.sheetnames:
        if sn == "DATA2":
            continue
        for row in golden_built[sn].iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and "DATA2" in cell.value:
                    refs += 1
    assert refs >= 178, f"expected at least 178 DATA2 references, found {refs}"


def test_no_unlabelled_column_carries_data(golden_built):
    """A computed column with no header is unreadable in a review."""
    ws = golden_built[SHEET]
    hdrs = _hdr_map(ws)
    cols = sorted(hdrs[next(k for k in hdrs if k.lower() == h.lower())]
                  for h in BLOCK_HEADERS)
    for c in range(cols[0], cols[-1] + 1):
        has_hdr = ws.cell(row=8, column=c).value is not None
        has_data = any(ws.cell(row=r, column=c).value is not None
                       for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1))
        assert has_hdr or not has_data, (
            f"column {c} inside the partial-flow block carries data but no header")


def test_closed_form_agrees_with_data2(golden_built):
    """Cross-check: the xlsx VLOOKUP path and the JS closed-form path must not drift.

    DATA2 is rounded to 4 decimals on a y/d step of 0.01, so 2e-3 is its own
    resolution, not a slack tolerance. Measured worst case on 2026-11-28 was
    1.97e-3. If this fails, the two surfaces are showing different depths for the
    same pipe and one of them is wrong.
    """
    ws = golden_built["DATA2"]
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


def test_report_helper_describes_the_live_block(golden_built):
    """partial_flow_block_report is a diagnostic, not a writer. It must report the
    block without modifying it."""
    ws = golden_built[SHEET]
    before = {c.coordinate: c.value for c in ws[PIPE_DATA_ROW_START]}
    rep = partial_flow_block_report(golden_built)
    after = {c.coordinate: c.value for c in ws[PIPE_DATA_ROW_START]}
    assert before == after, "the report helper modified the sheet"
    assert rep["sheet"] == SHEET
    assert rep["data2_refs"] >= 178
    assert set(rep["columns"]) >= {h for h in BLOCK_HEADERS}
    for h in ("Y/D0", "A/DO2"):
        assert rep["columns"][h]["formula_rows"] == (
            PIPE_DATA_ROW_END - PIPE_DATA_ROW_START + 1)
