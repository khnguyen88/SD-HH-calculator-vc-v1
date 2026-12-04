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


def test_crown_drop_formula_at_row_10_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    f = ws["BO10"].value
    # Formula must reference inbound-side T10 (dsInvert) + O10 (height),
    # and outbound-side columns S (usInvert) + O (height) via MATCH on
    # toId=B10 against the fromId column $A:$A. IFERROR wraps so outfall
    # rows return "".
    assert f is not None and f.startswith("=")
    assert "T10" in f, f
    assert "O10" in f, f
    assert "MATCH(B10" in f, f
    assert "$A:$A" in f, f
    assert "INDEX($S:$S" in f, f
    assert "INDEX($O:$O" in f, f
    assert "IFERROR" in f, f


def test_crown_drop_formulas_populate_all_data_rows_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    for r in (10, 50, 98):
        f = ws[f"BO{r}"].value
        assert f is not None and f.startswith("="), f"row {r} missing formula"
        assert f"T{r}" in f
        assert f"O{r}" in f
        assert f"MATCH(B{r}" in f
    assert ws["BO99"].value is None, "formulas must stop at row 98"
    assert ws["BO9"].value is None, "formulas must start at row 10"


def test_invert_drop_formula_at_row_10_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    f = ws["BP10"].value
    # Invert Drop = inbound dsInvert - outbound usInvert.
    assert f is not None and f.startswith("=")
    assert "T10" in f
    assert "MATCH(B10" in f
    assert "INDEX($S:$S" in f
    assert "IFERROR" in f


def test_invert_drop_rows_10_50_98_populated_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    for r in (10, 50, 98):
        assert ws[f"BP{r}"].value is not None, f"BP{r} empty"
    assert ws["BP9"].value is None
    assert ws["BP99"].value is None


def test_status_formula_structure_advanced():
    """Status cell must reference BO{r} (crown drop), BP{r} (invert
    drop), carry both 0.1 and 0.2 thresholds as literals, and the
    text 'FAIL:' and 'warn:'."""
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    f = ws["BQ10"].value
    assert f is not None and f.startswith("=")
    assert "BO10" in f, f
    assert "BP10" in f, f
    assert "0.1" in f, f
    assert "0.2" in f, f
    assert "FAIL:" in f, f
    assert "warn:" in f, f
    assert '"OK"' in f, f
    assert '""' in f, f  # outfall case returns empty string


def test_status_populates_rows_10_through_98_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    for r in (10, 50, 98):
        assert ws[f"BQ{r}"].value is not None, f"BQ{r} empty"
    assert ws["BQ9"].value is None
    assert ws["BQ99"].value is None


def test_status_formula_references_outbound_lookup():
    """Status formula must be outfall-safe: either outbound-MATCH is
    wrapped in IFERROR, or the formula first tests ISNUMBER(BP10) /
    ISBLANK(BP10)."""
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    f = ws["BQ10"].value
    outfall_safe = ("IFERROR" in f) or ("ISNUMBER(BP10)" in f) or ("ISBLANK(BP10)" in f)
    assert outfall_safe, f"status must be outfall-safe: {f}"


def test_conditional_formatting_present_on_status_column_advanced():
    wb, ws = _fresh_sdc()
    insert_transition_check_columns(ws, ADVANCED_MAP)
    rules_by_range = list(ws.conditional_formatting._cf_rules.items())
    bq_rules = [r for key, rs in rules_by_range
                for r in rs
                if any(str(rng).startswith("BQ") for rng in key.sqref.ranges)]
    assert len(bq_rules) >= 2, f"expected >=2 CF rules on BQ, got {len(bq_rules)}"
    formulas = []
    for r in bq_rules:
        formulas.extend(r.formula or [])
    joined = " ".join(str(f) for f in formulas)
    assert "warn:" in joined, f"no 'warn:' CF rule: {joined}"
    assert "FAIL:" in joined, f"no 'FAIL:' CF rule: {joined}"
