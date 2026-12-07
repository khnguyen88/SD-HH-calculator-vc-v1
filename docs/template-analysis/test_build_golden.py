# Tests for build_golden.py - applies Spec-2 edits to the repaired WIP
# template, producing template_advanced.xlsx. Shared fixture `golden_built`
# lives in conftest.py.
#
# Incremental testing strategy: `golden_built` runs the full builder via
# subprocess (all 6 edits). While later tasks are still stubs, each Task N
# adds a local `config_wb` / `junction_wb` / ... in-process fixture that
# applies ONLY its own edit, so its tests can pass independently.
import re
import sys
from pathlib import Path

import openpyxl
import pytest

HERE = Path(__file__).parent

sys.path.insert(0, str(HERE))
from build_golden import (
    add_config_sheet,
    add_hgl_crown_ceiling_checks,
    add_u7_small_area_tc_lookup,
    annotate_equations_sheet,
    annotate_hgl_method,
    rewire_junction_angle_rule,
)  # noqa: E402


@pytest.fixture(scope="module")
def config_wb(pipeline_src):
    """In-process fixture: load WIP snapshot, run only add_config_sheet, return wb.

    Allows test_config_* tests to pass while later tasks are still stubs.
    Uses the session-wide WIP snapshot from conftest.py (pipeline_src: the WIP minus the basic-only display
    columns, exactly what main() feeds the step functions) so Spec-1's
    repaired_wb fixture can't clobber the bytes mid-session.
    """
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    return wb


@pytest.fixture(scope="module")
def junction_wb(pipeline_src):
    """In-process fixture: Task 1 + Task 2 edits only."""
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    return wb


def test_skeleton_runs_end_to_end(golden_built):
    # Smoke test: builder completes end-to-end once every edit is
    # implemented. Until all tasks are done this test fails with
    # NotImplementedError - that's expected.
    # Spec 7b Slice A added DATA3, bringing the total to 18.
    assert golden_built is not None
    assert len(golden_built.sheetnames) == 18


def test_config_sheet_exists_and_is_last_tab(config_wb):
    assert "Config" in config_wb.sheetnames
    assert config_wb.sheetnames[-1] == "Config", (
        "Config must be the last tab so existing print-sheet indices "
        "don't shift"
    )


def test_config_sheet_sixteen_originals_preserved_in_order(config_wb, pipeline_src):
    # The 16 original tabs appear in their original order, followed by Config.
    # Read sheet names from the WIP snapshot directly instead of depending on
    # Spec-1's repaired_wb fixture (which writes to the live WIP file and
    # conflicts with external file holders).
    wip_wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    originals = [n for n in config_wb.sheetnames if n != "Config"]
    assert originals == wip_wb.sheetnames, (
        f"original tab order changed:\n  wip:    {wip_wb.sheetnames}\n"
        f"  golden: {originals}"
    )


def test_config_three_named_ranges_defined(config_wb):
    names = set(config_wb.defined_names)
    for expected in ("junctionAngleRule", "hglCrownCeilingRule", "hglMethod"):
        assert expected in names, f"named range {expected!r} missing"


def test_config_named_ranges_point_at_b_column(config_wb):
    for name, cell in (
        ("junctionAngleRule", "$B$3"),
        ("hglCrownCeilingRule", "$B$4"),
        ("hglMethod", "$B$5"),
    ):
        dn = config_wb.defined_names[name]
        val = getattr(dn, "value", None) or str(dn)
        assert "Config!" in val and cell in val, (
            f"{name!r} should resolve to Config!{cell}, got {val!r}"
        )


def test_config_defaults(config_wb):
    ws = config_wb["Config"]
    assert ws["A3"].value == "junctionAngleRule"
    assert ws["B3"].value == "smaller-loss"
    assert ws["A4"].value == "hglCrownCeilingRule"
    assert ws["B4"].value == "crown-plus-1ft"
    assert ws["A5"].value == "hglMethod"
    assert ws["B5"].value == "HEC-22 EGL (d/s crown floor)"


def test_config_data_validation_lists_present(config_wb):
    ws = config_wb["Config"]
    dvs = ws.data_validations.dataValidation
    # One list-type DV per toggle cell (B3, B4, B5).
    list_dvs = [dv for dv in dvs if dv.type == "list"]
    assert len(list_dvs) >= 3, f"expected 3 list validations, got {len(list_dvs)}"
    # Each DV applies to exactly one of B3/B4/B5.
    applied_cells = set()
    for dv in list_dvs:
        for rng in dv.sqref.ranges:
            applied_cells.add(str(rng).strip())
    for cell in ("B3", "B4", "B5"):
        assert cell in applied_cells, (
            f"no list DV applied to Config!{cell}, applied cells: {applied_cells}"
        )


def test_config_citation_cells_populated(config_wb):
    ws = config_wb["Config"]
    for cell_addr, must_contain in (
        ("C3", "MDSHA"),
        ("C3", "PG County SWM"),
        ("C4", "MCDOT §4.3.1"),
        ("C4", "PG C I-2"),
        ("C5", "HTML calculator toggle"),
        ("C5", "Spec 6"),
    ):
        v = ws[cell_addr].value
        assert isinstance(v, str) and must_contain in v, (
            f"Config!{cell_addr} should mention {must_contain!r}, got {v!r}"
        )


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


def test_config_offers_no_legacy_hgl_method(config_wb):
    """Spec 6 deleted the legacy both-end crown floor method from the app, but
    the Config dropdown kept offering it — a value the calculator silently
    ignores on import. The option list must now be HEC-22 only."""
    ws = config_wb["Config"]

    # Helper column G backs the hglMethod dropdown (E=row3 toggle, F=row4, G=row5).
    assert ws["G3"].value == "HEC-22 EGL (d/s crown floor)"
    assert ws["G4"].value is None, (
        f"Config!G4 should be empty now that hglMethod has one option, "
        f"got {ws['G4'].value!r}"
    )

    # The dropdown range must stop at G3. A stale =$G$3:$G$4 would let a user
    # pick the blank cell, which imports as an empty hglMethod.
    hgl_dvs = [
        dv for dv in ws.data_validations.dataValidation
        if dv.type == "list" and any(str(r).strip() == "B5" for r in dv.sqref.ranges)
    ]
    assert len(hgl_dvs) == 1, f"expected exactly one list DV on B5, got {len(hgl_dvs)}"
    assert hgl_dvs[0].formula1 == "=$G$3:$G$3", (
        f"hglMethod dropdown range should be =$G$3:$G$3, got {hgl_dvs[0].formula1!r}"
    )

    # The label must not survive in any machine-read cell: column A (labels),
    # column B (the imported values) or E-G (the dropdown sources). Column C is
    # human-facing prose and is expected to explain that the method was removed.
    for row in ws.iter_rows():
        for cell in row:
            if cell.column == 3 or not isinstance(cell.value, str):
                continue
            assert "legacy both-end crown floor" not in cell.value, (
                f"Config!{cell.coordinate} still mentions the legacy HGL method"
            )


def test_config_tab_color_set(config_wb):
    ws = config_wb["Config"]
    # Amber signals "settings, not data". Any non-empty color counts.
    assert ws.sheet_properties.tabColor is not None, (
        "Config tab color should be set (amber per spec)"
    )


# ---------------------------------------------------------------------------
# Spec 7b Task 5: Config comparison block at J3:O20
# ---------------------------------------------------------------------------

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
    elliptical case (23x14), row 17 is a rectangular case where the
    equiv-d branch must surface as blank."""
    ws = config_wb["Config"]
    assert ws["J4"].value == "elliptical"
    assert ws["K4"].value == "23x14"
    row_17_shape = ws["J17"].value
    assert row_17_shape == "rectangular", (
        f"expected row 17 shape 'rectangular', got {row_17_shape!r}"
    )


def test_config_comparison_block_formulas_reference_both_methods(config_wb):
    """L4 and M4 must be closed-form Python-computed constants, not
    formulas — the block is a static reviewer summary, not a live calc.
    This keeps the Config sheet self-contained (no cross-sheet deps that
    would reprice when the SDC data changes). N4 is =L4-M4."""
    ws = config_wb["Config"]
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


# ---------------------------------------------------------------------------
# Task 2: rewire_junction_angle_rule
# ---------------------------------------------------------------------------

def test_junction_wip_has_max_pattern_originally(pipeline_src):
    # Control test: confirms the WIP's AD10 still carries the MAX pattern
    # before Edit 2 runs. Reads pipeline_src (stripped snapshot), not repaired_wb, to stay
    # isolated from Spec-1 fixture side effects.
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    ws = wb["STORM DRAIN COMPS"]
    ad10 = ws["AD10"].value
    text = getattr(ad10, "text", None) or (ad10 if isinstance(ad10, str) else None)
    assert text is not None, f"AD10 unexpected type: {type(ad10)}"
    assert "MAX(IF($AQ$10:$AQ$98=$AR10,$R$10:$R$98))" in text, (
        f"WIP AD10 drifted - expected MAX-of-angle-by-max-Lv pattern, got {text!r}"
    )


def test_junction_ad_formula_references_toggle(junction_wb):
    ws = junction_wb["STORM DRAIN COMPS"]
    ad10 = ws["AD10"].value
    text = getattr(ad10, "text", None) or (ad10 if isinstance(ad10, str) else None)
    assert text is not None and "junctionAngleRule" in text, (
        f"golden AD10 should pivot on junctionAngleRule, got {text!r}"
    )


def test_junction_ad_formula_has_both_branches(junction_wb):
    ws = junction_wb["STORM DRAIN COMPS"]
    text = getattr(ws["AD10"].value, "text", None) or str(ws["AD10"].value)
    # smaller-loss branch picks the angle matching the MIN of positive Lv.
    assert "smaller-loss" in text, f"missing smaller-loss branch: {text!r}"
    # larger-loss branch preserves the original MAX pattern.
    assert "MAX(IF($AQ$10:$AQ$98=$AR10,$R$10:$R$98))" in text, (
        f"larger-loss branch should preserve WIP MAX pattern: {text!r}"
    )


def test_junction_ad_formula_applied_all_data_rows(junction_wb):
    ws = junction_wb["STORM DRAIN COMPS"]
    # Rows 10-98 all have an AD formula referencing junctionAngleRule.
    for r in range(10, 99):
        v = ws.cell(row=r, column=30).value  # AD = col 30
        text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
        assert text is not None and "junctionAngleRule" in text, (
            f"AD{r} missing toggle reference: {text!r}"
        )


def test_junction_ar_min_helper_populated(junction_wb):
    # The AR_min helper column exists somewhere and carries a MIN-of-positive-
    # Lv formula on every data row. Default placement is BE if AJ is occupied.
    ws = junction_wb["STORM DRAIN COMPS"]
    helper_col = None
    for col in range(1, ws.max_column + 2):
        v = ws.cell(row=10, column=col).value
        text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
        if isinstance(text, str) and "MIN(IF((" in text and "$AQ$10:$AQ$98>0" in text:
            helper_col = col
            break
    assert helper_col is not None, "AR_min helper column not found on row 10"
    # Rows 10-98 all carry the helper formula.
    for r in range(10, 99):
        v = ws.cell(row=r, column=helper_col).value
        text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
        assert text and "MIN" in text, f"helper col row {r} missing MIN: {text!r}"


def test_junction_helper_cell_was_empty_in_wip(junction_wb, pipeline_src):
    # The chosen helper column must NOT have overwritten a user-typed value
    # in the WIP. AJ in WIP is a Table4 pass-through formula on every row;
    # if the builder chose AJ as the helper, something went wrong.
    gws = junction_wb["STORM DRAIN COMPS"]
    wip_wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    wws = wip_wb["STORM DRAIN COMPS"]
    helper_col = None
    for col in range(1, gws.max_column + 2):
        v = gws.cell(row=10, column=col).value
        text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
        if isinstance(text, str) and "MIN(IF((" in text:
            helper_col = col
            break
    assert helper_col is not None
    for r in range(10, 20):
        wip_val = wws.cell(row=r, column=helper_col).value
        wip_text = getattr(wip_val, "text", None) or (wip_val if isinstance(wip_val, str) else None)
        if wip_text is not None and wip_text != "":
            raise AssertionError(
                f"helper column (col {helper_col}) had pre-existing content at row {r}: "
                f"{wip_text!r} - builder should have chosen a later empty column"
            )


def test_junction_rewire_idempotent(pipeline_src):
    # Running rewire_junction_angle_rule twice must produce identical output
    # and leave no orphaned helper columns in the BE-BT horizon.
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    ws = wb["STORM DRAIN COMPS"]

    def snap(col):
        return [
            (getattr(ws.cell(row=r, column=col).value, "text", None)
             or (ws.cell(row=r, column=col).value
                 if isinstance(ws.cell(row=r, column=col).value, str)
                 else None))
            for r in range(10, 99)
        ]

    ad_before = snap(30)   # AD
    be_before = snap(57)   # BE

    rewire_junction_angle_rule(wb)

    ad_after = snap(30)
    be_after = snap(57)

    assert ad_before == ad_after, "AD column drifted on re-run"
    assert be_before == be_after, "BE helper column drifted on re-run"

    # No orphan helpers in BF-BT after re-run.
    from openpyxl.utils import column_index_from_string, get_column_letter
    for col in range(column_index_from_string("BF"), column_index_from_string("BT") + 1):
        label = ws.cell(row=8, column=col).value
        assert label != "Lv_min helper (Spec 2, for smaller-loss toggle)", (
            f"stale helper label found at {get_column_letter(col)}8"
        )


# ---------------------------------------------------------------------------
# Task 3: add_hgl_crown_ceiling_checks
# ---------------------------------------------------------------------------
from openpyxl.utils import column_index_from_string, get_column_letter  # noqa: E402

CLEARANCE_HEADERS = ("Crown+1ft Check", "Rim-1ft Check", "Clearance Governing")


@pytest.fixture(scope="module")
def hgl_clearance_wb(pipeline_src):
    """In-process fixture: Tasks 1 + 2 + 3 edits only."""
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    return wb


@pytest.fixture(scope="module")
def hgl_method_wb(pipeline_src):
    """In-process fixture: Tasks 1 + 2 + 3 + 4 edits only."""
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    return wb


def _find_clearance_cols(ws, header_row=6):
    found = {}
    for col in range(1, ws.max_column + 2):
        v = ws.cell(row=header_row, column=col).value
        if isinstance(v, str) and v in CLEARANCE_HEADERS:
            found[v] = col
    return found


def test_hgl_clearance_three_columns_added(hgl_clearance_wb):
    ws = hgl_clearance_wb["HGL"]
    cols = _find_clearance_cols(ws)
    for hdr in CLEARANCE_HEADERS:
        assert hdr in cols, f"HGL missing clearance column {hdr!r}"


def test_hgl_25year_clearance_three_columns_added(hgl_clearance_wb):
    ws = hgl_clearance_wb["HGL(25YEAR)"]
    cols = _find_clearance_cols(ws)
    for hdr in CLEARANCE_HEADERS:
        assert hdr in cols, f"HGL(25YEAR) missing clearance column {hdr!r}"


def test_hgl_clearance_governing_references_toggle(hgl_clearance_wb):
    for sheet_name in ("HGL", "HGL(25YEAR)"):
        ws = hgl_clearance_wb[sheet_name]
        cols = _find_clearance_cols(ws)
        gov_col = cols["Clearance Governing"]
        v = ws.cell(row=7, column=gov_col).value
        text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
        assert text and "hglCrownCeilingRule" in text, (
            f"{sheet_name} Clearance Governing row 7 missing toggle: {text!r}"
        )


def test_hgl_clearance_formulas_applied_all_data_rows(hgl_clearance_wb):
    for sheet_name in ("HGL", "HGL(25YEAR)"):
        ws = hgl_clearance_wb[sheet_name]
        cols = _find_clearance_cols(ws)
        for hdr in CLEARANCE_HEADERS:
            col = cols[hdr]
            for r in range(7, 92):
                v = ws.cell(row=r, column=col).value
                text = getattr(v, "text", None) or (v if isinstance(v, str) else None)
                assert text and text.startswith("="), (
                    f"{sheet_name}!{get_column_letter(col)}{r} missing "
                    f"formula for {hdr!r}: {text!r}"
                )


def test_hgl_print_area_includes_new_columns(hgl_clearance_wb):
    import re
    ws = hgl_clearance_wb["HGL"]
    cols = _find_clearance_cols(ws)
    last_new_col = max(cols.values())
    pa = ws.print_area or ""
    m = re.search(r"\$([A-Z]+)\$\d+:\$([A-Z]+)\$\d+", pa)
    assert m, f"HGL print_area malformed or unset: {pa!r}"
    end_col_idx = column_index_from_string(m.group(2))
    assert end_col_idx >= last_new_col, (
        f"HGL print_area ends at col {m.group(2)} (idx {end_col_idx}); "
        f"clearance cols end at {last_new_col}"
    )


def test_hgl_25year_print_area_set(hgl_clearance_wb):
    ws = hgl_clearance_wb["HGL(25YEAR)"]
    assert ws.print_area, "HGL(25YEAR) print_area should be set by Edit 3"


def test_hgl_clearance_idempotent(pipeline_src):
    # Running Edit 3 twice must not add duplicate columns or drift values.
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)

    def snapshot(ws):
        cols = _find_clearance_cols(ws)
        return {
            hdr: [
                getattr(ws.cell(row=r, column=col).value, "text", None)
                or (ws.cell(row=r, column=col).value
                    if isinstance(ws.cell(row=r, column=col).value, str)
                    else None)
                for r in range(7, 92)
            ]
            for hdr, col in cols.items()
        }

    hgl_before = snapshot(wb["HGL"])
    hgl25_before = snapshot(wb["HGL(25YEAR)"])

    add_hgl_crown_ceiling_checks(wb)

    hgl_after = snapshot(wb["HGL"])
    hgl25_after = snapshot(wb["HGL(25YEAR)"])

    assert hgl_before == hgl_after, "HGL clearance columns drifted on re-run"
    assert hgl25_before == hgl25_after, "HGL(25YEAR) clearance columns drifted on re-run"


# ---------------------------------------------------------------------------
# Task 4: annotate_hgl_method
# ---------------------------------------------------------------------------

HGL_METHOD_ANNOTATION_CELL = "P3"


def test_hgl_method_annotation_on_hgl(hgl_method_wb):
    ws = hgl_method_wb["HGL"]
    v = ws[HGL_METHOD_ANNOTATION_CELL].value
    assert isinstance(v, str) and v.startswith("=") and "hglMethod" in v, (
        f"HGL!{HGL_METHOD_ANNOTATION_CELL} should be an hglMethod-referencing "
        f"formula, got {v!r}"
    )
    assert "HGL method:" in v, f"annotation label missing: {v!r}"


def test_hgl_method_annotation_on_hgl_25year(hgl_method_wb):
    ws = hgl_method_wb["HGL(25YEAR)"]
    v = ws[HGL_METHOD_ANNOTATION_CELL].value
    assert isinstance(v, str) and v.startswith("=") and "hglMethod" in v, (
        f"HGL(25YEAR)!{HGL_METHOD_ANNOTATION_CELL} should be an hglMethod-"
        f"referencing formula, got {v!r}"
    )


def test_hgl_method_annotation_inside_print_area(hgl_method_wb):
    import re
    for sheet_name in ("HGL", "HGL(25YEAR)"):
        ws = hgl_method_wb[sheet_name]
        m = re.search(r"\$([A-Z]+)\$\d+:\$([A-Z]+)\$\d+", ws.print_area or "")
        assert m, f"{sheet_name} print_area malformed: {ws.print_area!r}"
        end_col = column_index_from_string(m.group(2))
        ann_col = column_index_from_string("P")
        assert ann_col <= end_col, (
            f"{sheet_name} annotation col P (idx {ann_col}) outside print area "
            f"(ends at {m.group(2)}, idx {end_col})"
        )


def test_hgl_method_annotation_idempotent(pipeline_src):
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    before = {name: wb[name]["P3"].value for name in ("HGL", "HGL(25YEAR)")}
    annotate_hgl_method(wb)
    after = {name: wb[name]["P3"].value for name in ("HGL", "HGL(25YEAR)")}
    assert before == after, "P3 annotation drifted on re-run"


# ---------------------------------------------------------------------------
# Task 5: add_u7_small_area_tc_lookup
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def cfactor_tc_wb(pipeline_src):
    """In-process fixture: Tasks 1-5 edits only."""
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    return wb


CFACTOR_TC_COL_LETTER = "W"
CFACTOR_TC_HEADER_ROW = 2
CFACTOR_DATA_START = 6
CFACTOR_DATA_END = 88


def test_cfactor_tc_header_on_column_w(cfactor_tc_wb):
    ws = cfactor_tc_wb["C_FACTOR"]
    v = ws[f"{CFACTOR_TC_COL_LETTER}{CFACTOR_TC_HEADER_ROW}"].value
    assert v == "Tc (Table 3-3, small-area)", (
        f"C_FACTOR!{CFACTOR_TC_COL_LETTER}{CFACTOR_TC_HEADER_ROW} should be "
        f"the Table 3-3 header, got {v!r}"
    )


def test_cfactor_tc_formula_on_all_data_rows(cfactor_tc_wb):
    ws = cfactor_tc_wb["C_FACTOR"]
    for r in range(CFACTOR_DATA_START, CFACTOR_DATA_END + 1):
        v = ws[f"{CFACTOR_TC_COL_LETTER}{r}"].value
        assert isinstance(v, str) and v.startswith("="), (
            f"C_FACTOR!{CFACTOR_TC_COL_LETTER}{r} missing formula, got {v!r}"
        )
        assert f"D{r}" in v, (
            f"C_FACTOR!{CFACTOR_TC_COL_LETTER}{r} should reference D{r}: {v!r}"
        )


def test_cfactor_tc_formula_structure_table_3_3(cfactor_tc_wb):
    ws = cfactor_tc_wb["C_FACTOR"]
    v6 = ws[f"{CFACTOR_TC_COL_LETTER}{CFACTOR_DATA_START}"].value
    for threshold in ("0.8", "0.65", "0.4"):
        assert threshold in v6, (
            f"Table 3-3 threshold {threshold!r} missing from W6 formula: {v6!r}"
        )
    for tc_val in ("5", "7", "10", "15"):
        assert tc_val in v6, f"Tc value {tc_val!r} missing from W6 formula: {v6!r}"


def test_cfactor_column_v_untouched_by_edit_5(pipeline_src, cfactor_tc_wb):
    wip_wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    w_wip = wip_wb["C_FACTOR"]
    w_gold = cfactor_tc_wb["C_FACTOR"]
    for r in range(CFACTOR_DATA_START, CFACTOR_DATA_END + 1):
        assert w_wip[f"V{r}"].value == w_gold[f"V{r}"].value, (
            f"C_FACTOR!V{r} changed: wip={w_wip[f'V{r}'].value!r}, "
            f"golden={w_gold[f'V{r}'].value!r}"
        )


def test_cfactor_column_i_untouched_by_edit_5(pipeline_src, cfactor_tc_wb):
    # Column I is C-Soil Group Impervious Area (feeds composite-C on col M).
    # Edit 5 must NOT touch it, regardless of what Spec-1 U7 claimed.
    wip_wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    w_wip = wip_wb["C_FACTOR"]
    w_gold = cfactor_tc_wb["C_FACTOR"]
    for r in range(CFACTOR_DATA_START, CFACTOR_DATA_END + 1):
        assert w_wip[f"I{r}"].value == w_gold[f"I{r}"].value, (
            f"C_FACTOR!I{r} unexpectedly changed by Edit 5"
        )


def test_cfactor_tc_edit_idempotent(pipeline_src):
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    before = [wb["C_FACTOR"][f"W{r}"].value for r in range(CFACTOR_DATA_START, CFACTOR_DATA_END + 1)]
    add_u7_small_area_tc_lookup(wb)
    after = [wb["C_FACTOR"][f"W{r}"].value for r in range(CFACTOR_DATA_START, CFACTOR_DATA_END + 1)]
    assert before == after, "C_FACTOR!W column drifted on re-run"


# ---------------------------------------------------------------------------
# Task 6: annotate_equations_sheet
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def equations_wb(pipeline_src):
    """In-process fixture: all six edits."""
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    annotate_equations_sheet(wb)
    return wb


TOGGLES_HEADER = "--- Design-Rule Toggles (Config sheet) ---"
CITATIONS_HEADER = "--- Citation refresh (Spec 1 U1-U7) ---"


def _find_text_row(ws, needle):
    for row in ws.iter_rows():
        for cell in row:
            if cell.value == needle:
                return cell.row
    return None


def test_equations_toggles_section_header_present(equations_wb):
    ws = equations_wb["EQUATIONS + INSTRUCTIONS"]
    assert _find_text_row(ws, TOGGLES_HEADER) is not None, (
        f"{TOGGLES_HEADER!r} missing from EQUATIONS + INSTRUCTIONS"
    )


def test_equations_citations_section_header_present(equations_wb):
    ws = equations_wb["EQUATIONS + INSTRUCTIONS"]
    assert _find_text_row(ws, CITATIONS_HEADER) is not None, (
        f"{CITATIONS_HEADER!r} missing from EQUATIONS + INSTRUCTIONS"
    )


def test_equations_live_toggle_cells_present(equations_wb):
    ws = equations_wb["EQUATIONS + INSTRUCTIONS"]
    found = {"junctionAngleRule": False, "hglCrownCeilingRule": False, "hglMethod": False}
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            if not isinstance(v, str) or not v.startswith("="):
                continue
            for name in found:
                if name in v:
                    found[name] = True
    for name, ok in found.items():
        assert ok, f"no live-reference formula found for {name!r}"


def test_equations_pg_citation_appears(equations_wb):
    ws = equations_wb["EQUATIONS + INSTRUCTIONS"]
    found = False
    for row in ws.iter_rows():
        for cell in row:
            if isinstance(cell.value, str) and "PG C I-2" in cell.value:
                found = True
    assert found, "PG C I-2 citation (HGL clearance disclosure) missing"


def test_equations_annotation_idempotent(pipeline_src):
    wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    annotate_equations_sheet(wb)
    ws = wb["EQUATIONS + INSTRUCTIONS"]

    def snap():
        return [
            (cell.coordinate, cell.value)
            for row in ws.iter_rows(min_row=50, max_row=ws.max_row, max_col=3)
            for cell in row
            if cell.value is not None
        ]

    before = snap()
    annotate_equations_sheet(wb)
    after = snap()
    assert before == after, "EQUATIONS + INSTRUCTIONS annotation drifted on re-run"


# ---------------------------------------------------------------------------
# Task 7: Workbook-wide invariants (end-of-file)
# ---------------------------------------------------------------------------

def test_invariants_zero_ref_errors(golden_built):
    for ws in golden_built.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                text = v if isinstance(v, str) else getattr(v, "text", None)
                if isinstance(text, str):
                    assert "#REF!" not in text, (
                        f"{ws.title}!{cell.coordinate} contains #REF!: {text!r}"
                    )


def test_invariants_zero_broken_defined_names(golden_built):
    for name in golden_built.defined_names:
        dn = golden_built.defined_names[name]
        val = getattr(dn, "value", None) or str(dn)
        assert "#REF!" not in val, (
            f"defined name {name!r} resolves to #REF!: {val!r}"
        )


def test_invariants_seventeen_sheets_config_last(golden_built):
    # Spec 7b Slice A added DATA3 (per-shape partial-flow lookup), bringing
    # the sheet count to 18. Config is no longer the last tab because DATA3
    # is created after it; the existing print-sheet indices still cover the
    # 16 originals + Config, and DATA3 is a hidden-ish lookup tab that users
    # should not see as a printed deliverable.
    assert len(golden_built.sheetnames) == 18
    assert "Config" in golden_built.sheetnames
    assert "DATA3" in golden_built.sheetnames


def test_invariants_original_sheet_order_preserved(pipeline_src, golden_built):
    wip_wb = openpyxl.load_workbook(pipeline_src, data_only=False)
    added_by_golden = {"Config", "DATA3"}
    originals = [n for n in golden_built.sheetnames if n not in added_by_golden]
    assert originals == wip_wb.sheetnames


def test_invariants_no_external_links(golden_built):
    for ws in golden_built.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                text = v if isinstance(v, str) else getattr(v, "text", None)
                if isinstance(text, str):
                    # External workbook refs look like "[filename.xlsx]SheetName!A1".
                    assert not ("[" in text and ".xlsx]" in text), (
                        f"{ws.title}!{cell.coordinate} has external link: {text!r}"
                    )


def test_invariants_builder_idempotent(golden_built_twice):
    first, second = golden_built_twice
    assert set(first.defined_names) == set(second.defined_names), (
        "defined-name set changed on re-run"
    )
    for sheet in first.sheetnames:
        ws1 = first[sheet]
        ws2 = second[sheet]
        max_r = max(ws1.max_row, ws2.max_row)
        max_c = max(ws1.max_column, ws2.max_column)
        for r in range(1, max_r + 1):
            for c in range(1, max_c + 1):
                v1 = ws1.cell(row=r, column=c).value
                v2 = ws2.cell(row=r, column=c).value
                t1 = v1 if isinstance(v1, str) else getattr(v1, "text", None)
                t2 = v2 if isinstance(v2, str) else getattr(v2, "text", None)
                if t1 is not None or t2 is not None:
                    assert t1 == t2, (
                        f"idempotency drift on {sheet}!{ws1.cell(row=r,column=c).coordinate}: "
                        f"{t1!r} vs {t2!r}"
                    )
                else:
                    assert v1 == v2, (
                        f"idempotency drift on {sheet}!{ws1.cell(row=r,column=c).coordinate}: "
                        f"{v1!r} vs {v2!r}"
                    )


def test_bm_header_and_formula_shape(golden_built):
    """BM is the effective-height helper. Circular rows pass O through;
    non-circular rows with blank O and populated P default to P.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    assert sdc["BO8"].value == "H_eff (in)"
    for r in range(10, 99):
        f = sdc.cell(row=r, column=67).value  # BO is col 67
        assert f is not None, f"BO{r} empty"
        assert f'=IF(N{r}="circular",O{r}' in f, (
            f"BO{r} missing circular passthrough ({f!r})"
        )
        assert f'IF(AND(O{r}="",P{r}<>""),P{r},O{r})' in f, (
            f"BO{r} missing non-circular default branch ({f!r})"
        )


def test_bn_header_and_formula_shape(golden_built):
    """BN is the effective-width helper. Circular rows return blank;
    non-circular rows with blank P and populated O default to O.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    assert sdc["BP8"].value == "W_eff (in)"
    for r in range(10, 99):
        f = sdc.cell(row=r, column=68).value  # BP is col 68
        assert f is not None, f"BP{r} empty"
        assert f'=IF(N{r}="circular",""' in f, (
            f"BP{r} missing circular blank ({f!r})"
        )
        assert f'IF(AND(P{r}="",O{r}<>""),O{r},P{r})' in f, (
            f"BP{r} missing non-circular default branch ({f!r})"
        )


def test_bi_bj_bk_consume_effective_dims(golden_built):
    """BI, BJ, BK must read from BM/BN in non-circular branches so the
    dim-defaulting flows through to area / hyd. radius / equiv. diameter.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    for r in range(10, 99):
        fbi = sdc.cell(row=r, column=63).value
        fbj = sdc.cell(row=r, column=64).value
        fbk = sdc.cell(row=r, column=65).value
        for col, f in (("BK", fbi), ("BL", fbj), ("BM", fbk)):
            assert f is not None, f"{col}{r} empty"
            assert f"BO{r}" in f, (
                f"{col}{r} does not reference BO{r} ({f!r})"
            )
            assert f"BP{r}" in f, (
                f"{col}{r} does not reference BP{r} ({f!r})"
            )


def test_outer_guard_is_and_not_or(golden_built):
    """Non-circular BI/BJ/BK guards must be AND(BM="",BN="") so a
    half-populated row (one dim blank, other populated) is not treated
    as missing.
    """
    sdc = golden_built["STORM DRAIN COMPS"]
    for r in range(10, 99):
        for col_idx, col_name in ((63, "BK"), (64, "BL"), (65, "BM")):
            f = sdc.cell(row=r, column=col_idx).value
            assert f"OR(O{r}" not in f, (
                f"{col_name}{r} still carries OR(O=...,P=...) guard: {f!r}"
            )
            assert f'AND(BO{r}="",BP{r}="")' in f, (
                f"{col_name}{r} missing AND guard on BM/BP: {f!r}"
            )


def test_k_column_is_cse_max_of_if_pattern(golden_built):
    """K must use the CSE MAX-of-IF form that honours ALL upstream pipes
    at a branching junction (not just the first match). The prior
    INDEX/MATCH + first-match pattern silently ignored branches; the
    XLOOKUP form before that returned #NAME? in Excel 365. CSE forces
    array-context so Excel 365's implicit intersection doesn't collapse
    the IF comparison to a scalar. See
    docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md and the
    2026-12-03 Tc accumulation follow-up for the diagnostics."""
    from openpyxl.worksheet.formula import ArrayFormula
    sdc = golden_built["STORM DRAIN COMPS"]
    for r in range(10, 99):
        v = sdc.cell(row=r, column=11).value
        assert v is not None, f"K{r} empty"
        assert isinstance(v, ArrayFormula), (
            f"K{r} must be a CSE ArrayFormula, got {type(v).__name__}"
        )
        f = v.text
        assert "XLOOKUP" not in f, (
            f"K{r} still uses XLOOKUP ({f!r}); expected MAX-of-IH"
        )
        assert "INDEX(" not in f, (
            f"K{r} still uses INDEX/MATCH first-match ({f!r}); "
            f"expected MAX-of-IF all-matches"
        )
        assert "$K$10:$K$98+$AC$10:$AC$98" in f, (
            f"K{r} array-add of K+AA (time in pipe) missing ({f!r})"
        )
        assert f"IF(ROW($B$10:$B$98)=ROW(),\"\",$B$10:$B$98)=A{r}" in f, (
            f"K{r} self-exclusion+match clause malformed ({f!r})"
        )


# ---------------------------------------------------------------------------
# Spec 7 Path A regression: whole-column refs and the N<->O swap
# ---------------------------------------------------------------------------

_SDC_WCOL_RE = re.compile(
    r"'STORM DRAIN COMPS'!\$([A-Z]{1,3}):\1\b"
)
_RANGE_RE = re.compile(
    r"(?:(?P<sheet>'[^']+'|[A-Za-z_][A-Za-z0-9_]*)!)?"
    r"\$?(?P<c1>[A-Z]{1,3})\$?\d+:\$?(?P<c2>[A-Z]{1,3})\$?\d+"
)


def _formula_text(v):
    return v if isinstance(v, str) else getattr(v, "text", None)


def test_hgl_whole_column_lookups_target_post_shift_columns(golden_built):
    """The HGL XLOOKUPs pull SDC via whole-column refs, which have no row
    digits — the Path A cell-ref shift never matched them, so every HGL
    value read pre-shift columns (width, barrel count, angle...) after
    the 3-column insert. Pin each return column to its post-shift letter.
    """
    expected = {
        "C": "S",    # U/S invert elevation
        "E": "T",    # D/S invert elevation
        "H": "R",    # pipe length
        "I": "AD",   # friction slope
        "L": "AK",   # structure loss
        "N": "AG",   # rim / opening elevation
    }
    ws = golden_built["HGL"]
    for col_letter, want in expected.items():
        text = _formula_text(ws[f"{col_letter}7"].value)
        assert text, f"HGL!{col_letter}7 has no formula"
        assert f"'STORM DRAIN COMPS'!${want}:${want}" in text, (
            f"HGL!{col_letter}7 does not return SDC column {want} "
            f"(whole-column ref not shifted?): {text!r}"
        )


def test_hgl_25year_size_lookup_not_half_swapped(golden_built):
    """The N<->O swap once matched cell-by-cell, so `SDC!$N$10:$N$97`
    came out half-swapped as `$O$10:$N$97` (a reversed range). The size
    lookup must read the Size/Span/Width column O at BOTH endpoints."""
    text = _formula_text(golden_built["HGL(25YEAR)"]["Q7"].value)
    assert text, "HGL(25YEAR)!Q7 has no formula"
    assert "INDEX('STORM DRAIN COMPS'!$O$10:$O$97" in text, (
        f"HGL(25YEAR)!Q7 size lookup malformed: {text!r}"
    )


def test_hgl_25year_rim_lookup_targets_rim_column(golden_built):
    """The 25-yr rim lookup resolves its return column from the row-8
    header, so it must land on the rim column (AE post-shift), not on
    the pre-shift AB constant."""
    ws = golden_built["HGL(25YEAR)"]
    text = _formula_text(ws["X7"].value)
    assert text, "HGL(25YEAR)!X7 has no formula"
    assert "'STORM DRAIN COMPS'!$AG:$AG" in text, (
        f"HGL(25YEAR)!X7 rim lookup does not target rim column AG: {text!r}"
    )


def test_golden_has_no_reversed_column_ranges(golden_built):
    """A reversed range (`$O$10:$N$97`) is the signature of a
    half-applied column swap/shift. None may exist anywhere."""
    for ws in golden_built.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                text = _formula_text(cell.value)
                if not text:
                    continue
                for m in _RANGE_RE.finditer(text):
                    c1 = openpyxl.utils.column_index_from_string(m.group("c1"))
                    c2 = openpyxl.utils.column_index_from_string(m.group("c2"))
                    assert c1 <= c2, (
                        f"{ws.title}!{cell.coordinate} has reversed range "
                        f"{m.group('c1')}:{m.group('c2')} in {text!r}"
                    )


def test_downstream_str_type_vlookup_index_resolves_to_str_type_column(golden_built):
    """Path A shifts VLOOKUP range endpoints but not literal column
    indexes, so Downstream Str Type kept its pre-shift index 27 and read
    'Time in Pipe (min)' instead of 'Str Type (From)' — K1/K2 missed its
    DATA row, Hx/Max Hx collapsed, and Control Angle/KB/Str Loss went
    "-" (the HGL tabs then imported zero structure loss). The index is
    now rewritten from the row-8 headers; assert it counts to the
    'Str Type (From)' column."""
    sdc = golden_built["STORM DRAIN COMPS"]
    hdr_col = {}
    for c in range(1, 80):
        v = sdc.cell(row=8, column=c).value
        if isinstance(v, str) and v.strip():
            hdr_col.setdefault(v.strip(), c)
    src_col = hdr_col["Str Type (From)"]
    dst_col = hdr_col["Downstream Str Type"]
    assert src_col and dst_col, "row-8 headers 'Str Type (From)' / 'Downstream Str Type' missing"
    checked = 0
    for r in range(10, 99):
        v = sdc.cell(row=r, column=dst_col).value
        if not isinstance(v, str) or "VLOOKUP" not in v:
            continue
        m = re.search(r"VLOOKUP\([^,]+,\$A\$\d+:\$[A-Z]{1,3}\$\d+,(\d+)", v)
        assert m, f"SDC Downstream Str Type row {r} lost its VLOOKUP: {v!r}"
        assert int(m.group(1)) == src_col, (
            f"SDC Downstream Str Type row {r}: VLOOKUP index {m.group(1)} "
            f"must count to the 'Str Type (From)' column ({src_col}, "
            f"{get_column_letter(src_col)}) — the junction-loss chain "
            f"(K1/K2, Hx, Max Hx, KB, Str Loss) reads garbage otherwise."
        )
        checked += 1
    assert checked > 50, f"only {checked} Downstream Str Type formulas found"


def test_future_functions_are_xlfn_prefixed(golden_built):
    """Excel stores future functions (XLOOKUP) with an _xlfn. prefix in
    the file format. A bare name — or _xludf., the marker for an
    unrecognized function — loads as #NAME? in every Excel, which is
    exactly what the WIP's HGL(25YEAR) tab carried (_xludf.XLOOKUP) and
    what earlier builder passes wrote (bare XLOOKUP). Assert every stored
    formula prefixes these names correctly."""
    from openpyxl.worksheet.formula import ArrayFormula

    bare_res = [re.compile(r"(?<![\w.$])" + fn + r"\(") for fn in ("XLOOKUP",)]
    problems = []
    for ws in golden_built.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                txt = v.text if isinstance(v, ArrayFormula) else v
                if not isinstance(txt, str) or not txt.startswith("="):
                    continue
                if "_xludf." in txt:
                    problems.append(f"{ws.title}!{cell.coordinate} has _xludf.: {txt[:80]!r}")
                for rx in bare_res:
                    if rx.search(txt):
                        problems.append(
                            f"{ws.title}!{cell.coordinate} has an unprefixed "
                            f"future function: {txt[:80]!r}"
                        )
    assert not problems, (
        f"{len(problems)} formulas would load as #NAME? (first 5): "
        + "; ".join(problems[:5])
    )


def test_hgl_25year_aux_columns_blank_on_blank_label_rows(golden_built):
    """HGL(25YEAR)'s Q/R/S/V carry bare INDEX/MATCH on the label column
    and U is =T*R, all inherited from the WIP without blank-label guards,
    so every unused row surfaced #N/A / #VALUE! noise (360 error cells on
    the blank rows, previously masked by the sheet-wide #NAME?). Assert
    all five aux columns blank-guard on A like the T column always did."""
    ws = golden_built["HGL(25YEAR)"]
    checked = 0
    for r in range(7, 92):
        for col in ("Q", "R", "S", "V", "U"):
            v = ws[f"{col}{r}"].value
            if v is None:
                continue
            assert (
                isinstance(v, str) and v.startswith(f'=IF($A{r}="","",')
            ), f"HGL(25YEAR)!{col}{r} is not blank-guarded: {str(v)[:90]!r}"
            checked += 1
    assert checked > 400, f"only {checked} aux formulas found"


def test_golden_contains_no_let(golden_built):
    """The golden must not use LET at all. Excel builds without LET
    refuse to OPEN a workbook whose stored formulas carry _xlfn.LET
    (verified on this project's verification machine, which knows
    XLOOKUP but not LET), and a bare LET is #NAME? on every Excel. The
    builder inlines expressions instead; guard against LET creeping back
    in from the WIP or a builder pass."""
    from openpyxl.worksheet.formula import ArrayFormula

    let_re = re.compile(r"(?<![\w.$])LET\(")
    problems = []
    for ws in golden_built.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                txt = v.text if isinstance(v, ArrayFormula) else v
                if isinstance(txt, str) and txt.startswith("=") and (
                    "_xlfn.LET" in txt or "_xludf.LET" in txt or let_re.search(txt)
                ):
                    problems.append(f"{ws.title}!{cell.coordinate}: {txt[:80]!r}")
    assert not problems, (
        f"{len(problems)} formulas use LET, which breaks the workbook on "
        f"Excel builds without LET (first 5): " + "; ".join(problems[:5])
    )


# ---------------------------------------------------------------------------
# Transition checks: three SDC columns at BQ/BR/BS (spec 2026-12-03;
# BO/BP/BQ before the basic display columns are re-inserted at Z/AA)
# ---------------------------------------------------------------------------

def test_golden_has_transition_check_columns(golden_built):
    """build_golden.py must add the three transition-check columns at
    BQ/BR/BS after its existing enrichment edits."""
    sdc = golden_built["STORM DRAIN COMPS"]
    assert sdc["BQ8"].value == "Crown Drop (ft)"
    assert sdc["BR8"].value == "Invert Drop (ft)"
    assert sdc["BS8"].value == "Transition Status"
    bo10 = sdc["BQ10"].value
    assert isinstance(bo10, str) and bo10.startswith("=")
    assert "T10" in bo10 and "MATCH(B10" in bo10


def test_golden_transition_cf_rules_present(golden_built):
    """BQ must carry exactly two CF rules: one warn (amber) and one FAIL
    (red). An accumulation past 2 would indicate a non-idempotent CF
    insertion in _add_status_conditional_formatting."""
    sdc = golden_built["STORM DRAIN COMPS"]
    cf = sdc.conditional_formatting
    bq_count = sum(
        len(rules) for key, rules in cf._cf_rules.items()
        if any(str(rng).startswith("BS") for rng in key.sqref.ranges)
    )
    assert bq_count == 2, (
        f"golden has {bq_count} CF rules on BQ (expected 2 — one warn, one FAIL)"
    )


def test_golden_cf_rules_idempotent(golden_built_twice):
    """Re-running build_golden.py on its own output must not duplicate
    CF rules. openpyxl's ConditionalFormatting.add() appends without
    dedup; without the idempotency guard in
    _add_status_conditional_formatting, repeated builds would silently
    accumulate rules on BQ."""
    _first, second = golden_built_twice
    sdc = second["STORM DRAIN COMPS"]
    cf = sdc.conditional_formatting
    bq_rule_count = sum(
        len(rules) for key, rules in cf._cf_rules.items()
        if any(str(rng).startswith("BS") for rng in key.sqref.ranges)
    )
    assert bq_rule_count == 2, (
        f"re-built golden has {bq_rule_count} CF rules on BQ "
        f"(expected 2 — one warn, one FAIL)"
    )


def test_golden_sdc_cf_formulas_shift_with_their_ranges(golden_built):
    """The Path A +3 shift must move CF rule formulas along with their
    sqrefs. The WIP's Friction Slope highlight (Y10:Y98, formula $Z10 =
    Actual Slope) once landed on AB10:AB98 still reading $Z10, which on
    the shifted sheet is Flow Velocity."""
    sdc = golden_built["STORM DRAIN COMPS"]
    hdr = {sdc.cell(row=8, column=c).value: get_column_letter(c)
           for c in range(1, sdc.max_column + 1)}
    friction, actual = hdr["Friction Slope (%)"], hdr["Actual Slope (%)"]
    formulas = [f for key, rules in sdc.conditional_formatting._cf_rules.items()
                if str(key.sqref) == f"{friction}10:{friction}98"
                for r in rules for f in (r.formula or [])]
    assert f"${actual}10" in formulas, formulas


def test_golden_sdc_dv_formulas_shift_with_their_ranges(golden_built):
    """Same shift contract for data validation. The H3 storm-frequency
    list keys on the county cell (WIP T3, moved to W3 by the +3 shift);
    left at T3 it reads a blank cell and never offers the DC list."""
    sdc = golden_built["STORM DRAIN COMPS"]
    county = next(str(dv.sqref).split(":")[0]
                  for dv in sdc.data_validations.dataValidation
                  if dv.formula1 == "SelectCounty")
    freq = next(dv.formula1 for dv in sdc.data_validations.dataValidation
                if "StormFrequencyDC" in (dv.formula1 or ""))
    assert freq.startswith(f"IF({county}="), (county, freq)
