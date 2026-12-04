"""Verify DATA2 cleanup invariants.

After cleanup:
  - DATA2!A1:C101 unchanged (headers + values preserved).
  - DATA2!D1:L101 completely empty.
  - STORM DRAIN COMPS VLOOKUP formulas unchanged in string form.
"""
from pathlib import Path
import openpyxl

HERE = Path(__file__).parent
WIP = HERE.parent / "calc-templates" / "template_basic.xlsx"
GOLDEN = HERE.parent / "calc-templates" / "template_advanced.xlsx"


def _assert_data2_clean(wb):
    ws = wb["DATA2"]
    for col_letter in ("A", "B", "C"):
        v = ws[f"{col_letter}1"].value
        assert v is not None, f"DATA2!{col_letter}1 header missing"
    assert ws["A2"].value == 0
    assert ws["B101"].value == 1
    assert ws["C101"].value == 0.7854
    for col_letter in ("D", "E", "F", "G", "H", "I", "J", "K", "L"):
        for r in range(1, 102):
            v = ws[f"{col_letter}{r}"].value
            assert v in (None, ""), (
                f"DATA2!{col_letter}{r} should be empty, got {v!r}"
            )


def _assert_sdc_vlookup_intact(wb, path_a=False):
    """WIP VLOOKUPs at BB/BD; golden (Path A +3, display cols +2) at BE/BG.

    Spec 7b Slice B wraps the BE/BG formulas in a partialFlowMethod branch so
    they are no longer a lone VLOOKUP. The invariant this test guards is that
    the legacy DATA2 lookup is *still preserved somewhere in the formula* —
    the equivalent-d branch — so a user selecting that mode gets the same
    numbers as before. Asserting substring presence catches drift without
    pinning the whole branching envelope.
    """
    sdc = wb["STORM DRAIN COMPS"]
    if path_a:
        be10 = sdc["BE10"].value
        bg10 = sdc["BG10"].value
        assert 'VLOOKUP(BD10,DATA2!$A$2:$D$101,2)' in be10, (
            f"BE10 lost its DATA2 VLOOKUP (col 2 / Y/D ratio): {be10!r}"
        )
        assert 'VLOOKUP(BD10,DATA2!$A$2:$D$101,3)' in bg10, (
            f"BG10 lost its DATA2 VLOOKUP (col 3 / A/D^2 ratio): {bg10!r}"
        )
    else:
        bb10 = sdc["BB10"].value
        bd10 = sdc["BD10"].value
        assert bb10 == '=IFERROR(VLOOKUP(BA10,DATA2!$A$2:$D$101,2),"")', (
            f"BB10 formula drifted: {bb10!r}"
        )
        assert bd10 == '=IFERROR(VLOOKUP(BA10,DATA2!$A$2:$D$101,3),"")', (
            f"BD10 formula drifted: {bd10!r}"
        )


def test_wip_data2_cleaned():
    wb = openpyxl.load_workbook(WIP, data_only=False)
    _assert_data2_clean(wb)
    _assert_sdc_vlookup_intact(wb, path_a=False)


def test_golden_data2_cleaned():
    wb = openpyxl.load_workbook(GOLDEN, data_only=False)
    _assert_data2_clean(wb)
    _assert_sdc_vlookup_intact(wb, path_a=True)
