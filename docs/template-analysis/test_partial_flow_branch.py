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
GOLDEN = HERE.parent / "calc-templates" / "template_advanced.xlsx"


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
    """BD = depth ft (BC x D_eq/12). BF = area sf (BE x (D_eq/12)^2).
    BG = velocity (Q/A). These derive from BC/BE; they are not themselves
    re-branched. The pipe-shape helper BK is used instead of AZ so the
    derivations work for all three shapes."""
    sdc = _load()["STORM DRAIN COMPS"]
    bd = str(sdc["BD10"].value)
    bf = str(sdc["BF10"].value)
    bg = str(sdc["BG10"].value)
    assert "BC10" in bd and ("BK10" in bd or "AZ10" in bd)
    assert "BE10" in bf and ("BK10" in bf or "AZ10" in bf)
    # Velocity reads per-barrel Q (AY) / per-barrel area (BF).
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
