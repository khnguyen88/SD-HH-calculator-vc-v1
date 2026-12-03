"""Unit tests for transition_checks.py — inserts Crown Drop / Invert Drop /
Transition Status columns into a STORM DRAIN COMPS sheet. Operates on
in-memory openpyxl workbooks for speed and isolation (no dependency on the
real xlsx files)."""
from openpyxl import Workbook
from transition_checks import insert_transition_check_columns


ADVANCED_MAP = {
    "fromId": "A", "toId": "B", "height": "O",
    "usInvert": "S", "dsInvert": "T",
    "newStartCol": "BO",
}


def _fresh_sdc():
    """Return an openpyxl workbook with an empty STORM DRAIN COMPS sheet."""
    wb = Workbook()
    ws = wb.active
    ws.title = "STORM DRAIN COMPS"
    return wb, ws


def test_headers_inserted_at_row_8():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    assert ws["BO8"].value == "Crown Drop (ft)"
    assert ws["BP8"].value == "Invert Drop (ft)"
    assert ws["BQ8"].value == "Transition Status"
