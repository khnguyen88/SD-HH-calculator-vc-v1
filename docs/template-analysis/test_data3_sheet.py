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
    # CSV stores a_over_afull to 6 decimals (`:.6f`), so near the invert the
    # absolute tolerance governs (relative tolerance breaks down at a~1e-3).
    assert ws["C2"].value == pytest.approx(expected_a, abs=1e-6)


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
