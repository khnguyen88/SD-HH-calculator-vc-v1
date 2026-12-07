# Apply Spec-2 edits to the Spec-1 repaired WIP template to produce the
# golden rulebook-aligned template.
#
# Usage: python build_golden.py <wip_source.xlsx> <golden_output.xlsx>
#
# Seven edits are applied in order (all idempotent):
#   1. add_config_sheet        - new Config tab with 3 toggle named ranges
#   2. rewire_junction_angle_rule - toggle-aware controlling-angle formula
#   3. add_hgl_crown_ceiling_checks - clearance columns on HGL + HGL(25YEAR)
#   4. annotate_hgl_method     - top-of-sheet hglMethod stamp
#   5. add_u7_small_area_tc_lookup - Table 3-3 Tc lookup on C_FACTOR col W
#   6. annotate_equations_sheet - toggle + citation annotations
#   7. wire_hgl_method         - HGL G/K/M cols IF-branch on hglMethod (Spec 3)
#
# Spec: docs/superpowers/specs/2026-11-25-golden-template-design.md
import re
import sys

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.formula import ArrayFormula


CONFIG_SHEET_NAME = "Config"

SDC_SHEET = "STORM DRAIN COMPS"
SDC_DATA_START = 10
SDC_DATA_END = 98

# Preferred helper column (first free). WIP's AJ is a Table4 pass-through
# on every data row, so AJ is not free. BE is the first free column past
# the active data block (A:BD).
HELPER_COL_PREFERRED = "BE"

# Row-8 label written by rewire_junction_angle_rule.  Unique to this builder;
# used by _clear_prior_junction_helper to detect and remove stale helpers.
HELPER_LABEL_TEXT = "Lv_min helper (Spec 2, for smaller-loss toggle)"


def _find_free_column_for_helper(ws, start_col_letter="BE"):
    # Scan columns right of (inclusive) start_col_letter for one with no
    # value in any data row. Returns the column letter.
    #
    # Uses `ws._cells.get((r, col))` instead of `ws.cell(row=r, column=col)`
    # because the latter materializes an empty Cell object on miss, and
    # that silently expands `ws.max_column`. On a 16-col scan over
    # SDC's 89 data rows that is up to 1,424 phantom cells — enough to
    # push the saved sheet's <dimension> out to col BT before any real
    # edit runs. Excel then fires "Repaired Records: Cell information"
    # because the stated dimension overruns the populated range.
    start_col = openpyxl.utils.column_index_from_string(start_col_letter)
    for col in range(start_col, start_col + 16):  # 16-col safety horizon
        letter = get_column_letter(col)
        occupied = False
        for r in range(SDC_DATA_START, SDC_DATA_END + 1):
            cell = ws._cells.get((r, col))
            if cell is not None and cell.value not in (None, ""):
                occupied = True
                break
        if not occupied:
            return letter
    raise RuntimeError(
        f"no free column found for AR_min helper near {start_col_letter}"
    )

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


def add_config_sheet(wb):
    # Idempotent: if Config already exists, remove and rebuild. Guarantees
    # the sheet ends up as the last tab even if a prior run left it mid-list.
    if CONFIG_SHEET_NAME in wb.sheetnames:
        del wb[CONFIG_SHEET_NAME]
    # Also drop any stale defined names so we don't double-register.
    for name in ("junctionAngleRule", "hglCrownCeilingRule", "hglMethod", "partialFlowMethod"):
        if name in wb.defined_names:
            del wb.defined_names[name]

    ws = wb.create_sheet(CONFIG_SHEET_NAME)
    ws.sheet_properties.tabColor = "FFC107"  # amber

    # Row 1 header, merged A1:C1.
    ws["A1"] = (
        "Project-level design-rule toggles - DO NOT DELETE. "
        "Read by Spec 3 calculator/visualizer import."
    )
    ws.merge_cells("A1:C1")
    ws["A1"].font = Font(bold=True)
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    editable_fill = PatternFill("solid", fgColor="FFFBEB")  # light yellow
    mono = Font(name="Consolas", size=11)
    label_font = Font(bold=True)
    cite_font = Font(italic=True, color="666666")

    for row_idx, (name, default, options, citation) in enumerate(CONFIG_ROWS, start=3):
        # Column A: label.
        ws.cell(row=row_idx, column=1, value=name).font = label_font
        ws.cell(row=row_idx, column=1).alignment = Alignment(horizontal="right")

        # Column B: editable default value (dropdown-backed).
        b = ws.cell(row=row_idx, column=2, value=default)
        b.font = mono
        b.fill = editable_fill

        # Column C: citation / informational text.
        c = ws.cell(row=row_idx, column=3, value=citation)
        c.font = cite_font
        c.alignment = Alignment(wrap_text=True, vertical="top")

        # Columns E-G: hidden helper lists, one option pair per toggle at E/F/G.
        helper_col = 5 + (row_idx - 3)  # E=5, F=6, G=7
        for opt_idx, opt in enumerate(options, start=3):
            ws.cell(row=opt_idx, column=helper_col, value=opt)

        # Data validation: list sourced from this toggle's helper column. The
        # range end follows len(options) — a fixed $3:$4 would pull a blank cell
        # into single-option lists, which Excel then accepts as a valid choice.
        helper_letter = openpyxl.utils.get_column_letter(helper_col)
        last_opt_row = 3 + len(options) - 1
        dv = DataValidation(
            type="list",
            formula1=f"=${helper_letter}$3:${helper_letter}${last_opt_row}",
            allow_blank=False,
        )
        dv.error = f"Must be one of: {', '.join(options)}"
        dv.errorTitle = "Invalid toggle value"
        dv.errorStyle = "stop"
        ws.add_data_validation(dv)
        dv.add(b)

        # Workbook-scoped named range for this toggle.
        wb.defined_names[name] = DefinedName(
            name=name,
            attr_text=f"{CONFIG_SHEET_NAME}!$B${row_idx}",
        )

    # Hide helper columns E-G-H (one per toggle; count derived from
    # CONFIG_ROWS so adding a fifth toggle in the future adds I without
    # a separate edit here).
    for i in range(len(CONFIG_ROWS)):
        col_letter = openpyxl.utils.get_column_letter(5 + i)  # E=5, F=6, G=7, H=8, ...
        ws.column_dimensions[col_letter].hidden = True

    # Column widths.
    ws.column_dimensions["A"].width = 22
    ws.column_dimensions["B"].width = 38
    ws.column_dimensions["C"].width = 70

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


def _clear_prior_junction_helper(ws):
    # Idempotency: clear any helper column left by a previous run of this
    # builder. Detect by matching the row-8 label string, which is unique
    # to our edit and won't collide with WIP content.
    #
    # Uses `ws._cells.get((8, col))` instead of `ws.cell(row=8, column=col)`
    # so that scanning a run of empty columns doesn't materialize 16 ghost
    # cells on row 8 (same openpyxl trap as `_find_free_column_for_helper`
    # above — see its comment for the Excel-repair consequence).
    start = openpyxl.utils.column_index_from_string(HELPER_COL_PREFERRED)
    for col in range(start, start + 16):
        cell = ws._cells.get((8, col))
        if cell is not None and cell.value == HELPER_LABEL_TEXT:
            for r in range(SDC_DATA_START, SDC_DATA_END + 1):
                ws.cell(row=r, column=col).value = None
            ws.cell(row=8, column=col).value = None


def rewire_junction_angle_rule(wb):
    ws = wb[SDC_SHEET]
    # Spec 7 Path A awareness: if cols have been shifted (N8=Pipe Shape),
    # target the shifted positions: AD→AG, AQ→AT, AR→AU, R→U.
    path_a = ws["N8"].value == "Pipe Shape"
    ad_col  = "AG" if path_a else "AD"
    aq_col  = "AT" if path_a else "AQ"
    ar_col  = "AU" if path_a else "AR"
    ang_col = "U"  if path_a else "R"

    _clear_prior_junction_helper(ws)
    helper_letter = _find_free_column_for_helper(ws, HELPER_COL_PREFERRED)

    for r in range(SDC_DATA_START, SDC_DATA_END + 1):
        helper_formula = (
            f'=IFERROR(MIN(IF(($B${SDC_DATA_START}:$B${SDC_DATA_END}=$A{r})'
            f'*(${aq_col}${SDC_DATA_START}:${aq_col}${SDC_DATA_END}>0),'
            f'${aq_col}${SDC_DATA_START}:${aq_col}${SDC_DATA_END})),0)'
        )
        helper_coord = f"{helper_letter}{r}"
        ws[helper_coord] = ArrayFormula(helper_coord, helper_formula)

        ad_coord = f"{ad_col}{r}"
        ad_formula = (
            f'=IF({ar_col}{r}="","",IF({ar_col}{r}=0,"-",'
            f'IF(junctionAngleRule="smaller-loss",'
            f'MAX(IF(($B${SDC_DATA_START}:$B${SDC_DATA_END}=$A{r})'
            f'*(${aq_col}${SDC_DATA_START}:${aq_col}${SDC_DATA_END}={helper_letter}{r}),'
            f'${ang_col}${SDC_DATA_START}:${ang_col}${SDC_DATA_END})),'
            f'MAX(IF(${aq_col}${SDC_DATA_START}:${aq_col}${SDC_DATA_END}=${ar_col}{r},'
            f'${ang_col}${SDC_DATA_START}:${ang_col}${SDC_DATA_END})))))'
        )
        ws[ad_coord] = ArrayFormula(ad_coord, ad_formula)

    # Also write a header-row note so engineers can see which column is the
    # helper. Row 8 is the SDC's dynamic label row.
    ws[f"{helper_letter}8"] = HELPER_LABEL_TEXT


HGL_HEADER_ROW = 6
HGL_DATA_START = 7
HGL_DATA_END = 91

CLEARANCE_HEADERS = ("Crown+1ft Check", "Rim-1ft Check", "Clearance Governing")

# Column letters on both HGL sheets that this edit reads.
HGL_COL_UPSTREAM_CROWN = "D"    # U/S (FROM) CROWN
HGL_COL_HGL_AT_FROM = "M"       # HGL ELEV IN "FROM" STR
HGL_COL_RIM_IN_PLACE = "N"      # TOP/OPENING ELEV OF "FROM" STR (HGL sheet only)

SDC_LOOKUP_A = "'STORM DRAIN COMPS'!$A:$A"
SDC_LOOKUP_B = "'STORM DRAIN COMPS'!$B:$B"
SDC_RIM_HEADER = "Str Top Elevation or Opening (From)"


def _sdc_rim_return_ref(wb):
    # Resolve the rim column from its row-8 header so the lookup is
    # correct whether the input is the pre-shift WIP (rim at AB) or an
    # already-built golden (rim at AE). A hard-coded letter made the
    # builder non-idempotent: the first run's ref was shifted AB->AE by
    # the Path A pass, then a re-run wrote AB back.
    sdc = wb["STORM DRAIN COMPS"]
    for cell in sdc[8]:
        if cell.value == SDC_RIM_HEADER:
            letter = cell.column_letter
            return f"'STORM DRAIN COMPS'!${letter}:${letter}"
    raise RuntimeError(
        f"header {SDC_RIM_HEADER!r} not found on STORM DRAIN COMPS row 8"
    )


def _rim_cell_formula_for_hgl_25year(r, rim_return):
    # HGL(25YEAR) has no rim column; pull from SDC via (From, To) pair.
    return (
        f'IF(OR(A{r}="",B{r}=""),"",'
        f'XLOOKUP(1,({SDC_LOOKUP_A}=$A{r})*({SDC_LOOKUP_B}=$B{r}),'
        f'{rim_return}))'
    )


def _clear_prior_clearance_cols(ws):
    # Idempotency: scan the whole header row for cells whose text matches
    # one of our clearance headers. Clear the full data range and header
    # cell for any match.
    from openpyxl.cell.cell import MergedCell as _MergedCell
    for col in range(1, ws.max_column + 2):
        cell = ws.cell(row=HGL_HEADER_ROW, column=col)
        if isinstance(cell, _MergedCell):
            continue
        hdr = cell.value
        if isinstance(hdr, str) and hdr in CLEARANCE_HEADERS:
            for r in range(HGL_DATA_START, HGL_DATA_END + 1):
                ws.cell(row=r, column=col).value = None
            ws.cell(row=HGL_HEADER_ROW, column=col).value = None


def _first_empty_column_in_row(ws, row, start_col_letter):
    from openpyxl.cell.cell import MergedCell as _MergedCell
    start = openpyxl.utils.column_index_from_string(start_col_letter)
    for col in range(start, start + 32):
        cell = ws.cell(row=row, column=col)
        # Skip slave cells of a merged range — they are read-only and
        # cannot receive a header value.
        if isinstance(cell, _MergedCell):
            continue
        if cell.value in (None, ""):
            return col
    raise RuntimeError(
        f"no empty column found after {start_col_letter} on {ws.title}"
    )


def _add_checks_to_hgl_sheet(ws, rim_formula_fn, start_search_letter):
    _clear_prior_clearance_cols(ws)
    first_empty = _first_empty_column_in_row(ws, HGL_HEADER_ROW, start_search_letter)
    crown_col = first_empty
    rim_col = first_empty + 1
    gov_col = first_empty + 2

    crown_letter = openpyxl.utils.get_column_letter(crown_col)
    rim_letter = openpyxl.utils.get_column_letter(rim_col)
    gov_letter = openpyxl.utils.get_column_letter(gov_col)

    ws.cell(row=HGL_HEADER_ROW, column=crown_col, value="Crown+1ft Check")
    ws.cell(row=HGL_HEADER_ROW, column=rim_col, value="Rim-1ft Check")
    ws.cell(row=HGL_HEADER_ROW, column=gov_col, value="Clearance Governing")

    for r in range(HGL_DATA_START, HGL_DATA_END + 1):
        ws.cell(
            row=r, column=crown_col,
            value=(
                f'=IF({HGL_COL_HGL_AT_FROM}{r}="","",'
                f'IF({HGL_COL_HGL_AT_FROM}{r}-{HGL_COL_UPSTREAM_CROWN}{r}>1,'
                f'"FAIL","OK"))'
            ),
        )
        rim_expr = rim_formula_fn(r)
        hgl_ref = f"{HGL_COL_HGL_AT_FROM}{r}"
        # No LET here on purpose: Excel builds without LET (which exist —
        # the machine this template is verified on knows XLOOKUP but not
        # LET) REFUSE TO OPEN a workbook whose stored formulas carry
        # _xlfn.LET, and a bare LET is #NAME? on every Excel. Inline the
        # rim expression twice instead.
        ws.cell(
            row=r, column=rim_col,
            value=(
                f'=IF(OR({rim_expr}="",{hgl_ref}=""),"",'
                f'IF({rim_expr}-{hgl_ref}<1,"FAIL","OK"))'
            ),
        )
        ws.cell(
            row=r, column=gov_col,
            value=(
                f'=IF(OR({crown_letter}{r}="",{rim_letter}{r}=""),"",'
                f'IF(hglCrownCeilingRule="crown-plus-1ft",'
                f'IF(OR({crown_letter}{r}="FAIL",{rim_letter}{r}="FAIL"),'
                f'"FAIL","OK"),{rim_letter}{r}))'
            ),
        )

    # Extend/set print area to include all three new columns through the
    # end of the data range.
    ws.print_area = f"$A$1:${gov_letter}${HGL_DATA_END}"


def add_hgl_crown_ceiling_checks(wb):
    hgl = wb["HGL"]
    _add_checks_to_hgl_sheet(
        hgl,
        rim_formula_fn=lambda r: f"{HGL_COL_RIM_IN_PLACE}{r}",
        start_search_letter="S",  # Q is user-input, R is a note
    )
    hgl25 = wb["HGL(25YEAR)"]
    rim_return = _sdc_rim_return_ref(wb)
    _add_checks_to_hgl_sheet(
        hgl25,
        rim_formula_fn=lambda r: _rim_cell_formula_for_hgl_25year(r, rim_return),
        start_search_letter="W",  # Q-V are 25-yr aux columns
    )


HGL_METHOD_STAMP_COORD = "P3"


def annotate_hgl_method(wb):
    for sheet_name in ("HGL", "HGL(25YEAR)"):
        ws = wb[sheet_name]
        cell = ws[HGL_METHOD_STAMP_COORD]
        cell.value = '="HGL method: " & hglMethod'
        cell.font = Font(bold=True, italic=True)
        cell.alignment = Alignment(horizontal="right")


CFACTOR_SHEET = "C_FACTOR"
CFACTOR_TC_COL = "W"
CFACTOR_TC_HDR_ROW = 2
CFACTOR_DATA_RANGE = range(6, 89)  # inclusive 6..88


def add_u7_small_area_tc_lookup(wb):
    ws = wb[CFACTOR_SHEET]
    skipped = []

    ws[f"{CFACTOR_TC_COL}{CFACTOR_TC_HDR_ROW}"] = "Tc (Table 3-3, small-area)"

    for r in CFACTOR_DATA_RANGE:
        existing = ws[f"{CFACTOR_TC_COL}{r}"].value
        if existing is None or existing == "":
            pass
        elif isinstance(existing, str) and existing.startswith("=") and (
            f"D{r}" in existing or f"$D${r}" in existing
        ) and (f"M{r}" in existing or f"$M${r}" in existing):
            # Already looks like our formula from a prior run.
            continue
        else:
            skipped.append(r)
            continue
        ws[f"{CFACTOR_TC_COL}{r}"] = (
            f'=IF(D{r}="","",'
            f'IF(D{r}>2,"",'
            f'IF(M{r}>=0.8,5,'
            f'IF(M{r}>=0.65,7,'
            f'IF(M{r}>=0.4,10,15)))))'
        )

    if skipped:
        print(
            f"Edit 5: skipped C_FACTOR!{CFACTOR_TC_COL} on rows "
            f"{skipped} (pre-existing unrelated content)"
        )


EQ_SHEET = "EQUATIONS + INSTRUCTIONS"
EQ_TOGGLES_HEADER = "--- Design-Rule Toggles (Config sheet) ---"
EQ_CITATIONS_HEADER = "--- Citation refresh (Spec 1 U1-U7) ---"
EQ_BLOCK_HEIGHT = 54  # Number of rows our block occupies (conservative upper bound)


def _eq_find_row(ws, needle, col=1):
    for r in range(1, ws.max_row + 1):
        if ws.cell(row=r, column=col).value == needle:
            return r
    return None


def annotate_equations_sheet(wb):
    ws = wb[EQ_SHEET]

    start = _eq_find_row(ws, EQ_TOGGLES_HEADER)
    if start is None:
        start = ws.max_row + 2  # one blank row spacer

    def write(row_offset, col, value, bold=False):
        c = ws.cell(row=start + row_offset, column=col, value=value)
        if bold:
            c.font = Font(bold=True)

    # Clear EQ_BLOCK_HEIGHT rows below start so a prior longer annotation is
    # replaced cleanly on idempotent re-run.
    for r in range(start, start + EQ_BLOCK_HEIGHT):
        for col in range(1, 4):
            ws.cell(row=r, column=col).value = None

    # Toggles section.
    write(0, 1, EQ_TOGGLES_HEADER, bold=True)
    write(1, 1, "junctionAngleRule =")
    write(1, 2, "=junctionAngleRule")
    write(2, 1, "Controlling-angle procedure at 2-inflow junctions.")
    write(3, 1, "  MDSHA Ch. 5 / MCDOT §4.3.2.3: smaller Lv’s angle controls  [smaller-loss, default]")
    write(4, 1, "  PG SWM Ch. 8 p. 8-27 (Sept 30 2014): larger H’s angle controls  [larger-loss]")
    write(5, 1, "  Set on Config!B3. Affects STORM DRAIN COMPS!AD (controlling angle) and downstream Hb.")

    write(7, 1, "hglCrownCeilingRule =")
    write(7, 2, "=hglCrownCeilingRule")
    write(8, 1, "HGL vertical-clearance ceiling.")
    write(9, 1, "  MCDOT §4.3.1: HGL ≤ Crown + 1 ft AND HGL ≤ Rim − 1 ft  [crown-plus-1ft, default]")
    write(10, 1, "  PG C I-2: HGL ≤ Rim − 12” only (pipes may surcharge within the structure)  [rim-only]")
    write(11, 1, "  Set on Config!B4. Affects HGL and HGL(25YEAR) “Clearance Governing” column.")

    write(13, 1, "hglMethod =")
    write(13, 2, "=hglMethod")
    write(14, 1, "HGL-walk method.")
    write(15, 1, "  HEC-22 EGL (d/s crown floor) - HEC-22 §7.4 standard  [HEC-22, default]")
    write(16, 1, "  Legacy both-end crown floor - firm historical convention  [legacy]")
    write(17, 1, "  Set on Config!B5. Label-only in this template; Spec 3 wires xlsx HGL computation.")

    # Citations section.
    write(20, 1, EQ_CITATIONS_HEADER, bold=True)
    write(21, 1, "Junction-loss primary source - MDSHA Drainage Manual Ch. 5 p. 5-26 (Sept 2023), Fig 5-8")
    write(22, 1, "  (mirrored by MCDOT §4.3.2.3 p. 46, Revised Final June 2014).")
    write(23, 1, "Pipe slope - MCDOT §4.3.3(k) (15” and 18” ≥ 1.0%); our rule <24” ≥ 1.0% is a touch")
    write(24, 1, "  more conservative (catches 21” too) - intentional.")
    write(25, 1, "Time of concentration for small areas (≤ 2 acres) - MCDOT §3.2.1 Table 3-3:")
    write(26, 1, "  C ≥ 0.80 → 5 min; 0.65-0.79 → 7; 0.40-0.64 → 10; ≤ 0.39 → 15.")
    write(27, 1, "Composite C - MCDOT §3.4 area-weighted; PG SWM Ch. 8 §8.2.1 same intent.")
    write(28, 1, "PG DPIE checklist items affecting calculator-visible rules:")
    write(29, 1, "  C-19 (15” min pipe), G-8 (min cover: 1 ft RCP, 2 ft flexible),")
    write(30, 1, "  G-9 (0.1 ft min drop through structure), C-20 (400 ft max access spacing),")
    write(31, 1, "  C-21 (≤ 45° pipe-to-flat-wall), H-6 (last reach to outfall ≤ 1%),")
    write(32, 1, "  L-4 (channel armoring v > 5 fps cut / 4 fps fill),")
    write(33, 1, "  I-2 (HGL ≤ Rim − 1 ft; the crown-ceiling toggle disclosure).")

    # Spec 7c: partial-flow derivation. Names headers, not column letters —
    # letters shifted once already (Spec 7 Path A) and will shift again.
    # No string starts with '=': annotate_equations_sheet would store that
    # as a formula.
    write(36, 1, "PARTIAL FLOW DEPTH IN PIPES", bold=True)
    write(37, 1, "Q_full = (1.486/n) * A * R^(2/3) * S^(1/2)")
    write(38, 1, "Rearranged:  A*R^(2/3)/Do^(8/3)  =  Q*n / (1.486 * SQRT(S) * Do^(8/3))")
    write(39, 1, "The left side depends only on y/Do, so the right side determines the depth.")
    write(40, 1, "Lookup: DATA2 col A = A*R^(2/3)/Do^(8/3), col B = y/Do, col C = A/Do^2.")
    write(41, 1, "Recover:  y = (y/Do)*Do,   A = (A/Do^2)*Do^2,   V = Q/A,   hv = V^2/(2g).")
    write(42, 1, "Reported on STORM DRAIN COMPS under the headers:")
    write(43, 1, "  N, S, Q, 'D (in)', 'AR2/3 / Do8/3', 'Y/D0', 'Y', 'A/DO2', 'A', 'V'.")
    write(44, 1, "This sheet's parameter column uses 1.49; the calculator and visualizer use")
    write(45, 1, "1.486. The difference moves y/Do by far less than DATA2's own 0.01 grid.")
    write(46, 1, "NOTE: the HGL sheets do NOT use this velocity. They use Vout = Q / full")
    write(47, 1, "pipe area, which assumes the pipe runs at or near full depth at the")
    write(48, 1, "structure. This block is a check on that assumption, not an input to it.")


HGL_DATA_ROW_START = 7
HGL_DATA_ROW_END = 91
HGL_METHOD_LEGACY_LABEL = "legacy both-end crown floor"
HGL_METHOD_SHEETS = ("HGL", "HGL(25YEAR)")


def _hec22_strip_us_crown(legacy_body, us_crown_token):
    """Return the HEC-22 variant of a MAX(...) formula body.

    Drops the us_crown term from the first MAX(...) call encountered.
    Keeps everything else — IFERROR wrapper, IF(A{r}="",...) guard,
    additional MAX args like downstream chain lookups — verbatim.
    """
    # Match: MAX(<args>)  where <us_crown_token> is one of the comma-
    # separated args. Replace just that arg, preserving surrounding
    # tokens exactly.
    pattern = re.compile(
        r"MAX\(([^()]*(?:\([^()]*\)[^()]*)*)\)"
    )

    def strip_arg(match):
        inside = match.group(1)
        # Split on commas that are not inside parens.
        parts = []
        depth = 0
        start = 0
        for i, ch in enumerate(inside):
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            elif ch == "," and depth == 0:
                parts.append(inside[start:i])
                start = i + 1
        parts.append(inside[start:])
        filtered = [p for p in parts if p.strip() != us_crown_token]
        if len(filtered) == len(parts):
            # us_crown token not present in this MAX — leave untouched.
            return match.group(0)
        return "MAX(" + ",".join(filtered) + ")"

    # Only transform the first MAX we see (the crown-floor MAX, not
    # any nested MAX(IF(...)) downstream chain lookup).
    out, n = pattern.subn(strip_arg, legacy_body, count=1)
    return out


_IF_WRAP_RE = re.compile(
    r'^IF\(hglMethod="legacy both-end crown floor",(.+),(.+)\)$',
    re.DOTALL
)


def _unwrap_hgl_method(body):
    """Return the HEC-22 branch of an IF(hglMethod="legacy...",legacy,hec22)
    wrapper. For bodies without the wrapper, returns None.

    Spec 6 inverse of Spec 3 Task 18's _wrap_if_hgl_method. Used to strip
    the toggle from old wrapped formulas when rebuilding golden.
    """
    m = _IF_WRAP_RE.match(body)
    if not m:
        return None
    # Group 2 is the hec22 branch — the whole point of the strip.
    return m.group(2)


def wire_hgl_method(wb):
    """Make HGL and HGL(25YEAR) formulas use HEC-22 only (Spec 6).

    Spec 3 Task 18 wrapped HGL cols G/K/M with IF(hglMethod="legacy...",
    legacy, hec22). Spec 6 drops support for the legacy PG-County rule
    (user project is MDSHA/MCDOT/HEC-22 only). This function:

    1. For col K (the only col where the two branches actually differ):
       strip the D{r} us_crown term from the MAX(...) call, producing
       =IFERROR(IF(A{r}="","",MAX(J{r}+G{r})),"") — HEC-22 only.

    2. For cols G and M (where Task 18 wrapped defensively; both IF
       branches had identical bodies): unwrap to the plain body.

    Handles both forms:
      - Repaired WIP (no IF-wrap yet; col K has MAX(D{r},J{r}+G{r})) →
        strip us_crown directly.
      - Old golden with Task 18's IF-wrap → unwrap, then strip.

    Idempotent: a second run on an already-simplified file produces the
    same bytes (no "hglMethod" literal remains to re-process).

    ArrayFormula on G is preserved. No usages of the hglMethod named
    range remain; the named range itself stays defined on the Config
    sheet for forward-compat.
    """
    for sheet_name in HGL_METHOD_SHEETS:
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]

        for r in range(HGL_DATA_ROW_START, HGL_DATA_ROW_END + 1):
            # ---- Column G: ArrayFormula (CSE), no us_crown.
            gval = ws[f"G{r}"].value
            gtext = None
            is_array = False
            if isinstance(gval, ArrayFormula):
                gtext = gval.text
                is_array = True
            elif isinstance(gval, str) and gval.startswith("="):
                gtext = gval
            if gtext is not None:
                body = gtext.lstrip("=")
                unwrapped = _unwrap_hgl_method(body)
                if unwrapped is not None:
                    new_text = "=" + unwrapped
                    if is_array:
                        ws[f"G{r}"] = ArrayFormula(gval.ref, new_text)
                    else:
                        ws[f"G{r}"] = new_text

            # ---- Column K: plain formula, us_crown = D{r}.
            kval = ws[f"K{r}"].value
            if isinstance(kval, str) and kval.startswith("="):
                body = kval.lstrip("=")
                unwrapped = _unwrap_hgl_method(body)
                if unwrapped is not None:
                    # Formula was Task-18-wrapped — use the hec22 branch.
                    ws[f"K{r}"] = "=" + unwrapped
                else:
                    # Un-wrapped WIP formula — strip the us_crown term.
                    hec22 = _hec22_strip_us_crown(body, f"D{r}")
                    if hec22 != body:
                        ws[f"K{r}"] = "=" + hec22
                    # else: no us_crown present, leave alone.

            # ---- Column M: plain formula, no crown terms.
            mval = ws[f"M{r}"].value
            if isinstance(mval, str) and mval.startswith("="):
                body = mval.lstrip("=")
                unwrapped = _unwrap_hgl_method(body)
                if unwrapped is not None:
                    ws[f"M{r}"] = "=" + unwrapped

    return wb


PIPE_DATA_ROW_START = 10
PIPE_DATA_ROW_END = 98

# Path A insertion: Shape/Rise-Height/# at O/P/Q, after N (Size). All
# existing SDC columns at O (col 15) or beyond shift right by 3.
PATH_A_INSERT_AT = 15
PATH_A_SHIFT_BY = 3

# Match a single cell OR a two-endpoint range so the sheet qualifier at
# the start of the range governs BOTH endpoints. The prior pattern
# matched cell-by-cell, which meant that in `C_FACTOR!$B$6:$V$88` the
# second endpoint `$V$88` was treated as a sheetless local ref — and if
# the local sheet was SDC it would wrongly shift past insert_at. That
# silently corrupted the D / E / G / L / AH VLOOKUPs into C_FACTOR and
# DATA (C_FACTOR has no cols past V; INDEX/VLOOKUP into those extended
# ranges returned 0 or blank).
_PATH_A_CELL_REF_RE = re.compile(
    r"(?:(?P<sheet>'[^']+'|[A-Za-z_][A-Za-z0-9_]*)!)?"
    r"(?P<abs_col1>\$?)(?P<col1>[A-Z]{1,3})(?P<abs_row1>\$?)(?P<row1>\d+)"
    r"(?:(?P<colon>:)"
    r"(?P<abs_col2>\$?)(?P<col2>[A-Z]{1,3})(?P<abs_row2>\$?)(?P<row2>\d+))?"
)

# Whole-column refs (`SDC!$O:$O`) have no row digits, so the cell-ref
# pattern never matches them — without this second pattern the HGL
# XLOOKUPs kept pointing at pre-shift columns after the Path A insert.
# The (?!\d) lookahead keeps `A1:B2` ranges and `O10` cells from being
# half-matched as bare column letters.
_PATH_A_WCOL_REF_RE = re.compile(
    r"(?:(?P<sheet>'[^']+'|[A-Za-z_][A-Za-z0-9_]*)!)?"
    r"(?P<abs_col1>\$?)(?P<col1>[A-Z]{1,3}):(?P<abs_col2>\$?)(?P<col2>[A-Z]{1,3})"
    r"(?!\d)"
)


def _shift_refs_to_sdc(formula, local_sheet, target_sheet="STORM DRAIN COMPS",
                      insert_at=PATH_A_INSERT_AT, amount=PATH_A_SHIFT_BY):
    """Shift col-letter refs that point to STORM DRAIN COMPS right by `amount`
    when they're at column index >= insert_at. Handles local refs on SDC and
    explicit 'STORM DRAIN COMPS'!<col><row> refs from any sheet. Treats a
    range `Sheet!A1:B2` as a single unit — the sheet qualifier at the
    start applies to BOTH endpoints, so a cross-sheet range isn't half
    rewritten as a local ref."""
    import openpyxl.utils as _u
    target_norm = target_sheet.lower()

    def shift_one(col, col_idx, is_target):
        if is_target and col_idx >= insert_at:
            return _u.get_column_letter(col_idx + amount)
        return col

    def replace(m):
        sheet = m.group("sheet")
        if sheet is not None:
            is_target = sheet.strip("'").lower() == target_norm
        else:
            is_target = (local_sheet.lower() == target_norm)

        col1 = m.group("col1")
        col1_idx = _u.column_index_from_string(col1)
        new_col1 = shift_one(col1, col1_idx, is_target)

        prefix = (sheet + "!" if sheet else "")
        out = (prefix + m.group("abs_col1") + new_col1
               + m.group("abs_row1") + m.group("row1"))

        if m.group("colon"):
            col2 = m.group("col2")
            col2_idx = _u.column_index_from_string(col2)
            new_col2 = shift_one(col2, col2_idx, is_target)
            out += (":" + m.group("abs_col2") + new_col2
                    + m.group("abs_row2") + m.group("row2"))

        return out

    def replace_wcol(m):
        sheet = m.group("sheet")
        if sheet is not None:
            is_target = sheet.strip("'").lower() == target_norm
        else:
            is_target = (local_sheet.lower() == target_norm)
        if not is_target:
            return m.group(0)

        prefix = (sheet + "!") if sheet else ""
        new_cols = []
        for abs_col, col in ((m.group("abs_col1"), m.group("col1")),
                             (m.group("abs_col2"), m.group("col2"))):
            idx = _u.column_index_from_string(col)
            new_col = shift_one(col, idx, True) if idx >= insert_at else col
            new_cols.append(abs_col + new_col)
        return prefix + new_cols[0] + ":" + new_cols[1]

    shifted = _PATH_A_CELL_REF_RE.sub(replace, formula)
    return _PATH_A_WCOL_REF_RE.sub(replace_wcol, shifted)


def _swap_n_and_o_refs_on_sdc(wb):
    """Swap N{row} ↔ O{row} refs in SDC-targeting formulas across all
    sheets. Called after inserting the Pipe Shape column at N and
    shifting the pre-Spec-7 N (Size) data to O."""
    import openpyxl.utils as _u
    from openpyxl.worksheet.formula import ArrayFormula
    target_norm = "storm drain comps"
    # Range-aware: match a cell OR a two-endpoint range as one unit so
    # the sheet qualifier governs BOTH endpoints. The prior cell-by-cell
    # pattern left `SDC!$N$10:$N$97` half-swapped as `$O$10:$N$97` — the
    # second endpoint lost the qualifier and read as a local ref.
    SWAP_RE = re.compile(
        r"(?:(?P<sheet>'[^']+'|[A-Za-z_][A-Za-z0-9_]*)!)?"
        r"(?P<abs_col>\$?)(?P<col>N|O)(?P<abs_row>\$?)(?P<row>\d+)"
        r"(?::(?P<abs_col2>\$?)(?P<col2>N|O)(?P<abs_row2>\$?)(?P<row2>\d+))?"
    )

    def replace(local_sheet, m):
        sheet = m.group("sheet")
        if sheet is not None:
            sheet_clean = sheet.strip("'")
            is_target = sheet_clean.lower() == target_norm
        else:
            is_target = (local_sheet.lower() == target_norm)
        if not is_target:
            return m.group(0)

        def swapped(col):
            return "O" if col == "N" else "N"

        out = (
            (sheet + "!" if sheet else "")
            + m.group("abs_col") + swapped(m.group("col"))
            + m.group("abs_row") + m.group("row")
        )
        if m.group("col2") is not None:
            out += (
                ":" + m.group("abs_col2") + swapped(m.group("col2"))
                + m.group("abs_row2") + m.group("row2")
            )
        return out

    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if isinstance(v, ArrayFormula):
                    new_text = SWAP_RE.sub(lambda m: replace(ws.title, m), v.text)
                    if new_text != v.text:
                        cell.value = ArrayFormula(v.ref, new_text)
                elif isinstance(v, str) and v.startswith("="):
                    new_v = SWAP_RE.sub(lambda m: replace(ws.title, m), v)
                    if new_v != v:
                        cell.value = new_v


def _shift_array_formula_refs(ws, insert_at, shift_by):
    """Rewrite every ArrayFormula.ref on `ws` so cols at or past
    `insert_at` move by `+shift_by`. Pairs with `ws.insert_cols(...)`,
    which moves cells into the dict but leaves ArrayFormula.ref stale.
    """
    from openpyxl.worksheet.formula import ArrayFormula
    import openpyxl.utils as _u
    ref_cell_re = re.compile(r"(\$?)([A-Z]+)(\$?)(\d+)")

    def shift_a1(addr):
        m = ref_cell_re.match(addr)
        if not m:
            return addr
        a1, col, a2, row = m.groups()
        idx = _u.column_index_from_string(col)
        if idx < insert_at:
            return addr
        return f"{a1}{_u.get_column_letter(idx + shift_by)}{a2}{row}"

    def shift_range(ref):
        parts = ref.split(":")
        if len(parts) == 1:
            return shift_a1(parts[0])
        return f"{shift_a1(parts[0])}:{shift_a1(parts[1])}"

    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            if isinstance(v, ArrayFormula):
                new_ref = shift_range(v.ref)
                if new_ref != v.ref:
                    cell.value = ArrayFormula(new_ref, v.text)


def _shift_all_formulas_path_a(wb):
    """Walk every formula on every sheet, shift col refs that target
    STORM DRAIN COMPS columns >= position 15 by +3. Handles plain string
    formulas and ArrayFormula CSE cells."""
    from openpyxl.worksheet.formula import ArrayFormula
    count = 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if isinstance(v, ArrayFormula):
                    new_text = _shift_refs_to_sdc(v.text, ws.title)
                    if new_text != v.text:
                        cell.value = ArrayFormula(v.ref, new_text)
                        count += 1
                elif isinstance(v, str) and v.startswith("="):
                    new_v = _shift_refs_to_sdc(v, ws.title)
                    if new_v != v:
                        cell.value = new_v
                        count += 1
    return count


def _fix_downstream_str_type_vlookup_index(wb):
    """Path A shifts VLOOKUP range endpoints but not their literal column
    indexes. The Downstream Str Type lookup (VLOOKUP(<to>,$A$10:$AI$98,
    27,FALSE)) kept its pre-shift index, which now resolves to 'Time in
    Pipe (min)' instead of 'Str Type (From)' — so K1/K2 missed its DATA
    row, Hx/Max Hx collapsed to blank, and Control Angle/KB/Str Loss
    read "-" while the HGL tabs imported zero structure loss. Resolve
    the index from the row-8 headers (names headers, not column letters).
    Idempotent: rewrites the index to the same header-resolved value."""
    sdc = wb["STORM DRAIN COMPS"]
    hdr_col = {}
    for c in range(1, 80):
        v = sdc.cell(row=8, column=c).value
        if isinstance(v, str) and v.strip():
            hdr_col.setdefault(v.strip(), c)
    src_col = hdr_col.get("Str Type (From)")
    dst_col = hdr_col.get("Downstream Str Type")
    if not src_col or not dst_col:
        return 0
    # VLOOKUP counts its index from the range's first column ($A), so the
    # index equals the target's 1-based column number.
    want_idx = src_col
    fixed = 0
    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        cell = sdc.cell(row=r, column=dst_col)
        v = cell.value
        if not isinstance(v, str) or "VLOOKUP" not in v:
            continue
        new_v = re.sub(
            r"(VLOOKUP\([^,]+,\$A\$\d+:\$[A-Z]{1,3}\$\d+,)(\d+)(?=,)",
            lambda m: m.group(1) + str(want_idx),
            v,
        )
        if new_v != v:
            cell.value = new_v
            fixed += 1
    return fixed


def add_pipe_shape_columns(wb):
    """Spec 7 Path A: insert Pipe Shape / Width / # columns at O/P/Q on
    STORM DRAIN COMPS, right after N (Size). All existing SDC
    columns at col 15 (O) or beyond shift right by 3. Helper columns
    appended at the new tail (post-shift BE→BH).

    Non-idempotent: re-runs on an already-shifted workbook would insert
    ANOTHER 3 columns. Guard via N8 header check — if O8 already says
    "Pipe Shape", skip the shift.

    Fixes the pre-existing EQUATIONS cell content bug separately via
    annotate_equations_sheet (headers no longer start with "=").
    """
    if "STORM DRAIN COMPS" not in wb.sheetnames:
        return wb
    ws = wb["STORM DRAIN COMPS"]

    # Idempotency guard: if O8 already says "Pipe Shape", skip insertion.
    if ws["N8"].value == "Pipe Shape":
        return wb

    # Insert 3 blank columns at position 15 (O) — shifts all content right.
    ws.insert_cols(PATH_A_INSERT_AT, PATH_A_SHIFT_BY)

    # openpyxl's insert_cols moves cells but does NOT update the `ref`
    # attribute on ArrayFormula values. A single-cell array formula at
    # U10 (ref="U10") ends up living at X10 but still stamped with
    # ref="U10"; on save openpyxl writes `<f t="array" ref="U10">` on a
    # cell whose r="X10". Excel sees the mismatch, strips the array
    # wrapper, and re-evaluates the formula outside of array context.
    # For formulas using structured refs like
    # `Table4[[#This Row],[Column12]]`, that regular-formula evaluation
    # yields #VALUE! even when the operand cells hold valid numbers —
    # which is what manifested as "Column X (Q/A f/s) shows #VALUE!" on
    # STORM DRAIN COMPS.
    #
    # Fix: walk every ArrayFormula cell on this sheet and shift any col
    # in its `ref` that is >= insert_at by +shift_by. Must run on the
    # whole workbook (not just SDC) in case cross-sheet CSE formulas
    # reference SDC cells — but the ref ONLY needs shifting on SDC,
    # since insert_cols only moved cells on this sheet.
    _shift_array_formula_refs(ws, PATH_A_INSERT_AT, PATH_A_SHIFT_BY)

    # Shift formula references across the entire workbook.
    _shift_all_formulas_path_a(wb)

    # Extend the Excel Table range (Table4 spans SDC data rows 10..98;
    # insert_cols should extend automatically but confirm the ref).
    for tbl in list(ws.tables.values()):
        # Table ref like 'A9:BE98' — need to extend end col by +3.
        ref = tbl.ref
        m = re.match(r"^([A-Z]+)(\d+):([A-Z]+)(\d+)$", ref)
        if m:
            import openpyxl.utils as _u
            start_col, start_row, end_col, end_row = m.groups()
            end_idx = _u.column_index_from_string(end_col) + PATH_A_SHIFT_BY
            new_end_col = _u.get_column_letter(end_idx)
            tbl.ref = f"{start_col}{start_row}:{new_end_col}{end_row}"

    # Row-8 headers at the newly-inserted positions.
    # Per user: N=Pipe Shape (first), O=Size/Span/Width (next), P=Rise/Height, Q=#.
    # Swap N↔O (N originally had Size data; O is the newly-inserted
    # column). We also swap all N<row> ↔ O<row> cell refs across the
    # workbook so formulas keep pointing at the right physical data.
    # Step: save N data, write new content, swap formula refs.
    # Iterate to PIPE_DATA_ROW_END (98), not 99, so we don't materialize
    # a ghost cell at N99 that openpyxl would then treat as a "used"
    # cell and push the sheet dimension out to row 99. Excel reports
    # "Repaired Records: Cell information" when the sheet dimension
    # outruns the actual populated range by a whole row.
    saved_n_data = {}
    for r in range(1, PIPE_DATA_ROW_END + 1):
        saved_n_data[r] = ws[f"N{r}"].value
    # N now holds Pipe Shape; O holds Size/Span/Width (data from pre-shift N).
    ws["N8"] = "Pipe Shape"
    # O = first dimension (diameter / span / width), P = second (rise /
    # height): the DATA3 key O&"x"&P and rectangular aspect O/P rely on it.
    ws["O8"] = "Size/Span/Width (in)"
    ws["P8"] = "Rise/Height (in)"
    ws["Q8"] = "#"
    # Copy saved N data (rows 1-98 except header row 8) to O; write defaults to N.
    for r in range(1, PIPE_DATA_ROW_END + 1):
        if r == 8:
            continue  # headers already set
        if saved_n_data[r] is not None:
            ws[f"O{r}"] = saved_n_data[r]

    # Data-entry defaults on rows 10-98 for Pipe Shape (N) and # (Q).
    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        ws[f"N{r}"] = "circular"
        ws[f"Q{r}"] = 1

    # Swap N↔O references in all formulas across the workbook. Only refs
    # to SDC (local or 'STORM DRAIN COMPS'! prefixed). N and O are both
    # < col 15 so they weren't touched by the earlier shift.
    _swap_n_and_o_refs_on_sdc(wb)

    # The Downstream Str Type VLOOKUP's literal index rides above the
    # ref-shift regexes (a bare number, not a col-letter ref). Fix it after
    # the physical insert so it counts to the shifted 'Str Type (From)'.
    _fix_downstream_str_type_vlookup_index(wb)

    # Data validation on N (Pipe Shape) — dropdown with 3 options.
    dv_shape = DataValidation(
        type="list",
        formula1='"circular,elliptical,rectangular"',
        allow_blank=True,
        showErrorMessage=True,
    )
    dv_shape.error = "Pipe Shape must be one of: circular, elliptical, rectangular"
    dv_shape.errorTitle = "Invalid Pipe Shape"
    dv_shape.prompt = "Choose: circular, elliptical, or rectangular"
    dv_shape.promptTitle = "Pipe Shape"
    dv_shape.add(f"N{PIPE_DATA_ROW_START}:N{PIPE_DATA_ROW_END}")
    ws.add_data_validation(dv_shape)

    # Helper columns at the new tail. Pre-insert last col was BE (57); after
    # +3 shift BE→BH (60). Fresh positions for helpers: BI/BJ/BK (61/62/63).
    ws["BI8"] = "A (sf per barrel)"
    ws["BJ8"] = "R (ft per barrel)"
    ws["BK8"] = "D_eq (in)"
    # Spec 7b Slice B Task 4: BL = DATA3 block-start row helper.
    # Resolves which 100-row partial-flow block on DATA3 this pipe uses.
    #   - elliptical: MATCH "<O>x<P>" (e.g. "23x14") against DATA3!A2:A1601.
    #     Each size repeats 100 times; MATCH exact-match lands on the first
    #     occurrence. Block-start row = MATCH-relative-position + 1
    #     (shift of +1 because the search range starts at row 2).
    #   - rectangular: aspect = ROUND(O/P, 0) ∈ {1,2,3,4}; MATCH that
    #     integer against DATA3!F2:F401 (same 100-row-block layout).
    #     Block-start row = MATCH + 1.
    #   - circular: no block; return "" (circular uses DATA2 either way).
    ws["BL8"] = "DATA3 block start (per-shape)"
    ws["BM8"] = "H_eff (in)"
    ws["BN8"] = "W_eff (in)"

    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        # BM: effective height (in). Circular passes O through;
        # non-circular with blank O and populated P defaults to P.
        ws[f"BM{r}"] = (
            f'=IF(N{r}="circular",O{r},'
            f'IF(AND(O{r}="",P{r}<>""),P{r},O{r}))'
        )
        # BN: effective width (in). Circular is blank;
        # non-circular with blank P and populated O defaults to O.
        ws[f"BN{r}"] = (
            f'=IF(N{r}="circular","",'
            f'IF(AND(P{r}="",O{r}<>""),O{r},P{r}))'
        )
        # BK: equivalent diameter (in), shape-aware.
        # Non-circular branches read effective dims (BM/BN) so a
        # half-populated row still computes. Guard is AND on the
        # effective dims so a defaulted pair is treated as populated.
        ws[f"BK{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",2*BM{r}*BN{r}/(BM{r}+BN{r})),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",SQRT(BM{r}*BN{r})),'
            f'IF(O{r}="","",O{r})))'
        )
        # BI: Area A (sf per barrel).
        ws[f"BI{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",BM{r}*BN{r}/144),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",PI()*BM{r}*BN{r}/(4*144)),'
            f'IF(O{r}="","",PI()*O{r}^2/(4*144))))'
        )
        # BJ: Hydraulic radius R = A/P, shape-aware.
        #   circular:    R = D/4 = BK/48 ft (circle identity).
        #   rectangular: A = O*P/144 sf; P = 2(O+P)/12 ft;
        #                R = O*P / (24*(O+P)) ft.
        #   elliptical:  perimeter via Ramanujan I —
        #                P_in = (π/2)*[3(O+P) - √((3O+P)(O+3P))];
        #                R = A/P reduces algebraically to
        #                O*P / (24*(3(O+P) - √((3O+P)(O+3P)))) ft.
        # Guards: for rectangular/elliptical, both O and P must be set.
        # Spec 7b correction 4: must compute R from true geometry per
        # shape instead of reusing the D_eq/4 circle identity.
        ws[f"BJ{r}"] = (
            f'=IF(N{r}="rectangular",'
            f'IF(AND(BM{r}="",BN{r}=""),"",'
            f'IFERROR(BM{r}*BN{r}/(24*(BM{r}+BN{r})),"")),'
            f'IF(N{r}="elliptical",'
            f'IF(AND(BM{r}="",BN{r}=""),"",'
            f'IFERROR(BM{r}*BN{r}/(24*(3*(BM{r}+BN{r})'
            f'-SQRT((3*BM{r}+BN{r})*(BM{r}+3*BN{r})))),"")),'
            f'IFERROR(BK{r}/48,"")))'
        )

        # After shift: T→W (full flow), V→Y (Manning V), Y→AB (friction slope),
        # AV→AY (Q per barrel), AW→AZ (eff D), Z→AC (slope), S→V (Manning n).
        # Rewrite these to use helpers + Q (barrel count).
        ws[f"W{r}"] = (
            f'=IF(AC{r}="","",IF(BI{r}="","",'
            f'Q{r}*1.486/V{r}*BJ{r}^(2/3)*SQRT(AC{r})*BI{r}))'
        )
        ws[f"Y{r}"] = (
            f'=IF(AC{r}="","",IF(BJ{r}="","",'
            f'1.486/V{r}*BJ{r}^(2/3)*SQRT(AC{r})))'
        )
        ws[f"AB{r}"] = (
            f'=IF(A{r}="","",IF(BI{r}="","",IF(M{r}="","",'
            f'ROUND(((M{r}/Q{r}*V{r})/(1.486*BI{r}*BJ{r}^(2/3)))^2,6))))'
        )
        ws[f"AY{r}"] = f'=IF(M{r}="","",M{r}/Q{r})'
        ws[f"AZ{r}"] = f'=BK{r}'

        # Overwrite three WIP formulas whose structured refs name
        # table-column aliases that point at wrong semantic positions.
        # These were latent WIP bugs (dormant because WIP cells never
        # computed); the shift exposes them by causing Excel to cache
        # their output. For each, use a plain cell ref to the correct
        # physical column post-shift.
        #
        #   X  (Q/A f/s, V) — was `=Column12/((Column13/24)^2*π)` which
        #     resolved to Time-in-Pipe / Rain-Intensity² * π. Correct
        #     continuity velocity is per-barrel flow / per-barrel area:
        #     AY / BI. Automatically shape-aware because BI is.
        #
        #   AW (Manning n)  — was `=Column16` which resolves to Q
        #     (barrel count) post-shift. Manning's n is at V (was S
        #     pre-shift). Shift means V now.
        #
        #   AX (Slope S)    — was `=Column22` which resolves to X
        #     (Q/A velocity) post-shift. The slope used in Manning's
        #     for this row is the actual pipe slope AC (was Z pre-shift).
        ws[f"X{r}"] = (
            f'=IF(OR(AY{r}="",BI{r}="",BI{r}=0),"",AY{r}/BI{r})'
        )
        ws[f"AW{r}"] = f'=IF(V{r}="","",V{r})'
        ws[f"AX{r}"] = f'=IF(AC{r}="","",AC{r})'

        # AM: "PIPE HIGH INVERT ELEVATION" — was `=Column43` which
        # resolves to sheet col N = Pipe Shape ("circular") post-shift,
        # and pre-shift resolved to N = Size (12 in row 10) — neither is
        # an elevation. For gravity-flow storm drains the upstream
        # invert (where water enters) is the higher of the two inverts,
        # so AM = S (U/S invert elevation). Change this if the design
        # intent was actually max(S, T) or an upstream pipe's invert.
        ws[f"AM{r}"] = f'=IF(S{r}="","",S{r})'

        # AS: "V1/3, V2/3" — full-flow velocity used in AT for
        # junction-loss V² term. WIP formula was
        # `=W/(π*(AR/24)²)` which hardcodes circular area off a
        # sibling-pipe diameter lookup (AR = MAX(IF(A=B10, O))). The
        # physically-meaningful quantity is full-flow velocity on this
        # pipe: Qfull per barrel / area per barrel = (W/Q) / BI.
        # Automatically shape-aware because BI is. Change this if the
        # design intent was actually upstream or downstream pipe
        # velocity rather than current pipe's.
        ws[f"AS{r}"] = (
            f'=IF(OR(W{r}="",Q{r}="",BI{r}="",BI{r}=0),"",W{r}/Q{r}/BI{r})'
        )

        # K: "governing Time to Inlet" — max of this pipe's E
        # (own inlet time) or the longest upstream travel time
        # (K + Time-in-Pipe at AA) across ALL pipes draining into
        # this pipe's "From" structure. Spec 2026-12-03 follow-up:
        # the prior INDEX/MATCH form returned only the FIRST upstream
        # match, which at branching junctions (2+ inflow pipes to the
        # same From) silently ignored every branch after the first.
        # Rewrite to a MAX-of-IF form written as a single-cell CSE
        # ArrayFormula: CSE forces array-context so the IF comparison
        # propagates array-wise instead of collapsing to a scalar via
        # Excel 365's implicit intersection. The IF-mask excluding
        # the current row keeps Excel's static circular-reference
        # detector quiet; iterative calc (on) resolves the implicit
        # recursion. Verified against the user's LAMBDA-recursion
        # formula on template_basic row-by-row.
        ws[f"K{r}"] = ArrayFormula(
            f"K{r}",
            f'=IF(E{r}="","",'
            f'MAX(E{r},'
            f'MAX(IF(IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98)=A{r},'
            f'$K$10:$K$98+$AA$10:$AA$98,0))))',
        )

        # ----- Spec 7b Slice B Task 4: partial-flow branch -----
        # BL: DATA3 block-start row. MATCH returns 1-based relative position
        # inside the search range (A2:A1601 or F2:F401). Block starts at
        # row = relative_position + 1 (since the range starts at row 2 and
        # each size/aspect repeats in 100-row blocks, first occurrence is
        # the top of its block). Circular returns "".
        ws[f"BL{r}"] = (
            f'=IF(N{r}="elliptical",'
            f'IFERROR(MATCH(BM{r}&"x"&BN{r},DATA3!$A$2:$A$1601,0)+1,""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(MATCH(ROUND(IF(BN{r}=0,"",BM{r}/BN{r}),0),DATA3!$F$2:$F$401,0)+1,""),'
            f'""))'
        )

        # BC: depth ratio Y/D0. Branch on partialFlowMethod.
        #   equivalent-d: legacy DATA2 lookup (circular/elliptical);
        #                 rectangular → "" (spec correction 5: invalid).
        #   per-shape-lookup: VLOOKUP a_ratio against the DATA3 block
        #                 addressed via BL. Key = Q_per_barrel / Q_full =
        #                 AY/W; this is the a_ratio (first-order).
        # For elliptical the DATA3 block's a_ratio key is column C and
        # y_ratio is column D. For rectangular, a_ratio is column H and
        # y_ratio is column G (y_over_h at F+1=G, a_over_bh at F+2=H in the
        # rectangular layout). But the plan calls for column-2 lookup
        # within a $H:$I range — a_over_bh at H, r_over_h at I — so we
        # lose y. Reverse: the rectangular range must be $G$...:$H$... with
        # a_ratio at H (col 2) and y_ratio at G (col 1); VLOOKUP wants the
        # key column leftmost, so we need a different layout. The correct
        # per-shape depth lookup for rectangular uses the pair (a_ratio,
        # y_ratio) ordered as (H, G) — but VLOOKUP's key column must be
        # leftmost. So for rectangular depth we address G:H with the key
        # column arrangement given by DATA3's native (y_over_h, a_over_bh)
        # order, i.e. we cannot use VLOOKUP; INDEX+MATCH instead. Since
        # the elliptical layout has a_over_afull at C and y_over_rise at
        # B (col 2 of A:D), the elliptical lookup also needs INDEX+MATCH
        # because VLOOKUP requires the key column to be first in the
        # range. Use INDEX(y_col, MATCH(a_ratio, a_col, 1)) with sorted
        # a-columns for approximate-match. The DATA3 CSVs ARE monotonic
        # increasing in a_ratio per Slice A's contract.
        ws[f"BC{r}"] = (
            f'=IF(partialFlowMethod="equivalent-d",'
            f'IF(N{r}="rectangular","",'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,2),"")),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(INDEX(INDIRECT("DATA3!$B$"&BL{r}&":$B$"&(BL{r}+99)),'
            f'MATCH(AY{r}/W{r},INDIRECT("DATA3!$C$"&BL{r}&":$C$"&(BL{r}+99)),1)),""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(INDEX(INDIRECT("DATA3!$G$"&BL{r}&":$G$"&(BL{r}+99)),'
            f'MATCH(AY{r}/W{r},INDIRECT("DATA3!$H$"&BL{r}&":$H$"&(BL{r}+99)),1)),""),'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,2),""))))'
        )

        # BD: depth ft. BC's denominator depends on the branch:
        # equivalent-d reads DATA2 y/D at D_eq (BK). per-shape reads y/D
        # (circular, D = BM), y/rise (elliptical, DATA3 col B) or y/H
        # (rectangular, col G). Template convention for non-circular is
        # O = first dim (span / width), P = second (rise / height): the
        # calculator exports O = first number of "SPAN x RISE" / "W x H",
        # the DATA3 key is O&"x"&P ("23x14" = span x rise) and the
        # rectangular aspect is O/P = W/H. So rise / height is BN (W_eff
        # is a misnomer here), not BM and not D_eq.
        ws[f"BD{r}"] = (
            f'=IFERROR(BC{r}*IF(partialFlowMethod="equivalent-d",BK{r},'
            f'IF(N{r}="circular",BM{r},BN{r}))/12,"")'
        )

        # BE: area ratio A/A_full. Same branching as BC. For the per-shape
        # branch, AY/W (Q/Q_full) is used as the first-order a_ratio
        # approximation — the true relationship is
        # Q/Q_full = (A/A_full) * (R/R_full)^(2/3), so this treats the
        # (R/R_full)^(2/3) factor as ~1 near design flow. The INDIRECT
        # lookup returns the snapped a_ratio from DATA3's monotonic table,
        # which both satisfies the Slice B contract (parallel to BC) and
        # tolerates CSV discretization. equivalent-d is rectangular-invalid.
        ws[f"BE{r}"] = (
            f'=IF(partialFlowMethod="equivalent-d",'
            f'IF(N{r}="rectangular","",'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,3),"")),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(INDEX(INDIRECT("DATA3!$C$"&BL{r}&":$C$"&(BL{r}+99)),'
            f'MATCH(AY{r}/W{r},INDIRECT("DATA3!$C$"&BL{r}&":$C$"&(BL{r}+99)),1)),""),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(INDEX(INDIRECT("DATA3!$H$"&BL{r}&":$H$"&(BL{r}+99)),'
            f'MATCH(AY{r}/W{r},INDIRECT("DATA3!$H$"&BL{r}&":$H$"&(BL{r}+99)),1)),""),'
            f'IFERROR(VLOOKUP(BB{r},DATA2!$A$2:$D$101,3),""))))'
        )

        # BF: area sf (per barrel). Shape-aware denominator: rectangular =
        # O*P/144, elliptical = PI*O*P/(4*144), circular = (BK/12)^2 * PI/4
        # (D_eq^2 * PI/4). For the equivalent-d circular/elliptical legacy
        # path, BE is A/D_eq^2 so A = BE * (D_eq/12)^2 (D_eq = BK).
        # For the per-shape path, BE is A/A_full so A = BE * A_full.
        # Branch on method to pick the right multiplier.
        ws[f"BF{r}"] = (
            f'=IF(partialFlowMethod="equivalent-d",'
            f'IF(N{r}="rectangular","",'
            f'IFERROR(BE{r}*(BK{r}/12)^2,"")),'
            f'IF(N{r}="rectangular",'
            f'IFERROR(BE{r}*O{r}*P{r}/144,""),'
            f'IF(N{r}="elliptical",'
            f'IFERROR(BE{r}*PI()*O{r}*P{r}/(4*144),""),'
            f'IFERROR(BE{r}*(BK{r}/12)^2,""))))'
        )
        # Circular per-shape falls back to DATA2 col 3, which is A/D0^2
        # (full = 0.7854 = pi/4), not A/A_full. Multiplying it by the
        # full area pi*D^2/4 counted pi/4 twice: area 21% low, velocity
        # 27% high vs basic (2026-12-04, surfaced by the basic
        # "Partial Flow Velocity" column). A = (A/D^2) * D^2.

        # BG: velocity fps. Per-barrel Q / per-barrel area. Unchanged.
        ws[f"BG{r}"] = f'=IFERROR(AY{r}/BF{r},"")'

    return wb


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


def enable_iterative_calculation(wb):
    # Belt-and-suspenders: repair.py also sets this on the WIP, but the
    # golden builder enforces it so the setting survives any WIP edit
    # that silently flips it back off. Required because the HGL walking
    # formulas (G/K/M on HGL, array-IF Tc on STORM DRAIN COMPS!K) use
    # whole-column IF(array) patterns that Excel's static analyzer flags
    # as potentially circular - with iterate=False, those cells open blank.
    wb.calculation.iterate = True
    wb.calculation.iterateCount = 100
    wb.calculation.iterateDelta = 0.001


def repair_table_column_definitions(wb):
    """Pad every worksheet Table's tableColumns list so its length matches
    the width of the Table's ref.

    Excel requires exactly one <tableColumn> entry per column in the Table's
    ref range; any mismatch triggers "Removed Feature: Table" or
    "Removed Records: Table" on open. The WIP template inherits Tables with
    sparse column definitions (Table4 on STORM DRAIN COMPS declares 17
    columns for a 47-column ref; Table2 on MCDOT INLET COMPS declares 13
    for 21; Table22 on MCDOT PIPE COMPS declares 1 for 15) — these were
    created by an older tool and Excel has been auto-repairing them on
    every open ever since.

    Spec 7 Path A extends the Table4 ref by +3 columns (BE -> BH) via
    `add_pipe_shape_columns`, which widens the gap but does not cause it.
    This function closes the gap after every builder step has completed,
    adding synthetic tableColumn entries with unique IDs and names that
    do not collide with any names referenced by structured formulas
    (checked via grep against sheet3 and sheet8). Existing columns are
    left intact so structured refs like `Table4[[#This Row],[Column13]]`
    continue to resolve to the same position.
    """
    from openpyxl.worksheet.table import TableColumn
    import openpyxl.utils as u
    import re as _re

    for ws in wb.worksheets:
        for tname in list(ws.tables):
            tbl = ws.tables[tname]
            m = _re.match(r"([A-Z]+)(\d+):([A-Z]+)(\d+)", tbl.ref or "")
            if not m:
                continue
            start_col, _sr, end_col, _er = m.groups()
            ref_width = (u.column_index_from_string(end_col)
                         - u.column_index_from_string(start_col) + 1)
            existing = list(tbl.tableColumns)
            if len(existing) >= ref_width:
                continue
            used_ids = {tc.id for tc in existing}
            used_names = {tc.name for tc in existing}
            # Allocate IDs above the current max to guarantee uniqueness.
            next_id = max(used_ids) + 1 if used_ids else 1
            # Pick names that cannot collide with anything referenced by a
            # structured formula: use a "Col_Pad_" prefix. No code in this
            # repo references that prefix.
            pad_counter = 1
            for pos in range(len(existing) + 1, ref_width + 1):
                name = f"Col_Pad_{pad_counter}"
                while name in used_names:
                    pad_counter += 1
                    name = f"Col_Pad_{pad_counter}"
                used_names.add(name)
                existing.append(TableColumn(id=next_id, name=name))
                next_id += 1
                pad_counter += 1
            tbl.tableColumns = existing


def _shift_sdc_sheet_metadata(dst, insert_at=15, shift_by=3):
    """Shift STORM DRAIN COMPS sheet-level range metadata that openpyxl's
    `insert_cols` leaves stale.

    openpyxl's `ws.insert_cols(idx, n)` moves cell data but does not update
    mergeCells, conditionalFormatting sqrefs, dataValidation sqrefs, or
    column-width ranges. Excel sees those stale ranges on load and
    "repairs" them, emitting "Repaired Records: Cell information from
    /xl/worksheets/sheet3.xml" (plus a cascading "Repaired Records:
    Drawing" because the repair pass touches the containing part). Each
    rebuild carries the problem forward.

    Post-save step: parse sheet3.xml, shift every range so columns at or
    past `insert_at` move by `+shift_by`, and ranges that span the insert
    point extend their right edge by `+shift_by`. The sheet is located by
    name through the workbook/rels chain rather than by hardcoded path so
    this remains robust to sheet reordering.
    """
    import os
    import re
    import shutil
    import tempfile
    import zipfile
    from openpyxl.utils import column_index_from_string, get_column_letter

    def shift_col(idx):
        return idx + shift_by if idx >= insert_at else idx

    def shift_a1(addr):
        m = re.match(r"^(\$?)([A-Z]+)(\$?)(\d+)$", addr)
        if not m:
            return addr
        a1, col, a2, row = m.groups()
        return f"{a1}{get_column_letter(shift_col(column_index_from_string(col)))}{a2}{row}"

    def shift_range_str(rng):
        # "A1:B2" or "A1" — shift both endpoints, extending if straddling
        parts = rng.split(":")
        if len(parts) == 1:
            return shift_a1(parts[0])
        a, b = parts
        ma = re.match(r"^(\$?)([A-Z]+)(\$?)(\d+)$", a)
        mb = re.match(r"^(\$?)([A-Z]+)(\$?)(\d+)$", b)
        if not (ma and mb):
            return rng
        ac = column_index_from_string(ma.group(2))
        bc = column_index_from_string(mb.group(2))
        # Straddling case: left is before insert_at, right is past — only
        # the right endpoint shifts, so the range widens to cover the
        # inserted columns.
        if ac < insert_at <= bc:
            new_bc = bc + shift_by
            new_b = f"{mb.group(1)}{get_column_letter(new_bc)}{mb.group(3)}{mb.group(4)}"
            return f"{a}:{new_b}"
        return f"{shift_a1(a)}:{shift_a1(b)}"

    def shift_sqref(sqref):
        # sqref can be space-separated multi-range: "A1:B2 D3:E4"
        return " ".join(shift_range_str(p) for p in sqref.split())

    with zipfile.ZipFile(dst, "r") as src:
        names = src.namelist()
        wb_xml = src.read("xl/workbook.xml").decode("utf-8")
        wb_rels = src.read("xl/_rels/workbook.xml.rels").decode("utf-8")
        payloads = {n: src.read(n) for n in names}

    # Resolve STORM DRAIN COMPS -> sheet file path via the workbook's rId.
    sheet_rid = None
    for m in re.finditer(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"', wb_xml):
        if m.group(1) == "STORM DRAIN COMPS":
            sheet_rid = m.group(2)
            break
    if sheet_rid is None:
        return
    target_file = None
    # The Relationship element's attributes can appear in any order
    # (openpyxl writes Target before Id), so grab each attribute
    # independently from each <Relationship .../> tag. The `[^>]*`
    # (not `[^/]*`) is deliberate — the Type attribute contains a URL
    # with `/` characters.
    for m in re.finditer(r'<Relationship [^>]*/>', wb_rels):
        tag = m.group(0)
        id_m = re.search(r'Id="([^"]+)"', tag)
        tgt_m = re.search(r'Target="([^"]+)"', tag)
        if id_m and tgt_m and id_m.group(1) == sheet_rid:
            target = tgt_m.group(1)
            # Target like "worksheets/sheet3.xml"; normalize to the zip path.
            target_file = "xl/" + target.lstrip("/").removeprefix("xl/")
            break
    if target_file is None or target_file not in payloads:
        return

    before = payloads[target_file].decode("utf-8")
    after = before

    # 1. mergeCells: <mergeCell ref="..."/>
    after = re.sub(
        r'<mergeCell ref="([^"]+)"',
        lambda m: f'<mergeCell ref="{shift_range_str(m.group(1))}"',
        after,
    )
    # 2. conditionalFormatting: <conditionalFormatting sqref="...">
    after = re.sub(
        r'<conditionalFormatting sqref="([^"]+)"',
        lambda m: f'<conditionalFormatting sqref="{shift_sqref(m.group(1))}"',
        after,
    )
    # 2b. ...and the formulas inside CF rules and data validations.
    # Shifting only the sqref left Friction Slope's highlight (WIP
    # Y10:Y98 vs $Z10 = Actual Slope) on AB10:AB98 still reading $Z10 —
    # Flow Velocity after the shift — and the H3 storm-frequency list
    # keyed on T3 after the county cell moved to W3. Local refs in
    # sheet-level CF/DV are SDC refs.
    after = re.sub(
        r'<(conditionalFormatting|dataValidation)\b.*?</\1>',
        lambda blk: re.sub(
            r'(<formula[12]?>)(.*?)(</formula[12]?>)',
            lambda f: f.group(1) + _shift_refs_to_sdc(
                f.group(2), "STORM DRAIN COMPS",
                insert_at=insert_at, amount=shift_by) + f.group(3),
            blk.group(0), flags=re.S),
        after, flags=re.S,
    )
    # 3. dataValidation: <dataValidation ... sqref="...">
    after = re.sub(
        r'(<dataValidation [^>]*?sqref=")([^"]+)(")',
        lambda m: f'{m.group(1)}{shift_sqref(m.group(2))}{m.group(3)}',
        after,
    )
    # 4. column widths: <col min="N" max="M"/> — shift min/max separately
    # so ranges that straddle the insert point widen on the right. The
    # sentinel `max="16384"` (XFD — the last column Excel has) represents
    # "every column from min to the end of the sheet" and must stay at
    # 16384 after the shift, not become 16387; Excel treats 16385+ as
    # out-of-range and repairs the cols block.
    EXCEL_MAX_COL = 16384
    def shift_col_attrs(m):
        full = m.group(0)
        mi = int(re.search(r'min="(\d+)"', full).group(1))
        ma = int(re.search(r'max="(\d+)"', full).group(1))
        is_sentinel_max = ma == EXCEL_MAX_COL
        # Straddle: min<insert_at<=max → only shift max (or hold sentinel)
        if mi < insert_at <= ma:
            if not is_sentinel_max:
                new_max = ma + shift_by
                full = re.sub(r'max="\d+"', f'max="{new_max}"', full)
        elif mi >= insert_at:
            new_min = mi + shift_by
            full = re.sub(r'min="\d+"', f'min="{new_min}"', full)
            if not is_sentinel_max:
                new_max = ma + shift_by
                full = re.sub(r'max="\d+"', f'max="{new_max}"', full)
        return full
    after = re.sub(r'<col [^/]*/>', shift_col_attrs, after)

    if after == before:
        return

    payloads[target_file] = after.encode("utf-8")

    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".xlsx",
                                        dir=os.path.dirname(os.path.abspath(dst)))
    os.close(tmp_fd)
    try:
        with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as out:
            for n in names:
                out.writestr(n, payloads[n])
        shutil.move(tmp_path, dst)
    except Exception:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


# ------------------------------------------------------------------
# Spec 7c Task 7: partial-flow block diagnostic + row-8 labelling.
# Headers resolve by name, not column letter — letters shifted once
# (Spec 7 Path A, +3 at O) and will shift again. Hard-coding
# guarantees a silent repoint the next time a column is inserted.
# ------------------------------------------------------------------

PARTIAL_FLOW_BLOCK_HEADERS = [
    "N", "S", "Q", "D", "AR2/3 / Do8/3", "Y/D0", "Y", "A/DO2", "A", "V",
]


def _row8_header_col(ws, name):
    """Resolve a column by its row-8 header. Accepts the pre-labelling 'D'
    and the labelled 'D (in)' so the reporter stays idempotent across
    build invocations."""
    aliases = {name}
    if name == "D":
        aliases.add("D (in)")
    target = {a.strip().lower() for a in aliases}
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=8, column=c).value
        if v is not None and str(v).strip().lower() in target:
            return c
    raise KeyError(f"no row-8 header named {name!r} on {ws.title}")


def partial_flow_block_report(wb):
    """Describe the partial-flow block on STORM DRAIN COMPS without modifying it.

    The block (headers N, S, Q, D, AR2/3 / Do8/3, Y/D0, Y, A/DO2, A, V) was
    already fully computed before Spec 7c, with DATA2 carrying 178 live VLOOKUPs.
    This reporter exists so the pytest suite can pin that arrangement down: a
    future insert_cols call that repoints or truncates the chain will change
    these numbers and fail the guard tests, rather than silently producing
    wrong depths.
    """
    import openpyxl.utils as u

    ws = wb["STORM DRAIN COMPS"]
    columns = {}
    for name in PARTIAL_FLOW_BLOCK_HEADERS:
        c = _row8_header_col(ws, name)
        formula_rows = sum(
            1
            for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1)
            if isinstance(ws.cell(row=r, column=c).value, str)
            and ws.cell(row=r, column=c).value.startswith("=")
        )
        # Report under the LABELLED name so callers index with "D (in)" too.
        reported_name = ws.cell(row=8, column=c).value
        columns[reported_name] = {
            "letter": u.get_column_letter(c),
            "index": c,
            "formula_rows": formula_rows,
            "first_formula": ws.cell(row=PIPE_DATA_ROW_START, column=c).value,
        }
        # Also index by the canonical name so look-ups don't need to know
        # whether labelling has run yet.
        if reported_name != name:
            columns[name] = columns[reported_name]

    data2_refs = 0
    for sn in wb.sheetnames:
        if sn == "DATA2":
            continue
        for row in wb[sn].iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and "DATA2" in cell.value:
                    data2_refs += 1

    return {
        "sheet": "STORM DRAIN COMPS",
        "columns": columns,
        "data2_refs": data2_refs,
        "spare_columns": [
            u.get_column_letter(c)
            for c in range(
                columns["N"]["index"], columns["V"]["index"] + 1
            )
            if ws.cell(row=8, column=c).value is None
        ],
    }


def label_partial_flow_block(wb):
    """Spec 7c: clarify two row-8 headers in the partial-flow block.

    'D' is in inches (BB, BD and BF all divide it by 12 at the point of use)
    but the header carried no unit, which invites a reviewer to read it as
    feet. The spare column between 'D' and the parameter had no header at all.

    Row 8 only. This function must never touch a data row — the derivation
    formulas below row 8 already exist and are correct.
    """
    if "STORM DRAIN COMPS" not in wb.sheetnames:
        return wb
    ws = wb["STORM DRAIN COMPS"]

    d_col = _row8_header_col(ws, "D")
    if ws.cell(row=8, column=d_col).value == "D":
        ws.cell(row=8, column=d_col).value = "D (in)"

    # The spare column sits between D and the parameter column.
    param_col = _row8_header_col(ws, "AR2/3 / Do8/3")
    for c in range(d_col + 1, param_col):
        if ws.cell(row=8, column=c).value is None:
            ws.cell(row=8, column=c).value = "(spare)"
    return wb


# Future functions must be stored _xlfn.-prefixed in the file format; a
# bare name or an _xludf. prefix (Excel's marker for an unrecognized
# function) loads as #NAME? in every Excel version. The WIP's HGL(25YEAR)
# tab carries _xludf.XLOOKUP (that sheet never computed), and earlier
# builder passes wrote bare XLOOKUP text through openpyxl. The lookbehind
# keeps already-prefixed names unmatched. LET is deliberately absent: the
# golden must not contain LET at all — Excel builds without LET refuse to
# OPEN a workbook whose stored formulas carry _xlfn.LET (verified
# 2026-12-01 on this project's verification machine, which knows XLOOKUP
# but not LET); test_build_golden.py guards against it.
_FUTURE_FNS = ("XLOOKUP",)
_BARE_FUTURE_FN_RES = tuple(
    (fn, re.compile(r"(?<![\w.$])" + fn + r"\(")) for fn in _FUTURE_FNS
)


def normalize_future_function_prefixes(wb):
    """Rewrite bare- and _xludf-prefixed future functions to _xlfn. so the
    saved golden resolves them instead of showing #NAME?. Idempotent:
    _xlfn.-prefixed text is left alone."""
    from openpyxl.worksheet.formula import ArrayFormula
    fixed = 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if isinstance(v, ArrayFormula):
                    txt = v.text
                elif isinstance(v, str) and v.startswith("="):
                    txt = v
                else:
                    continue
                new = txt.replace("_xludf.", "_xlfn.")
                for fn, rx in _BARE_FUTURE_FN_RES:
                    new = rx.sub("_xlfn." + fn + "(", new)
                if new != txt:
                    if isinstance(v, ArrayFormula):
                        cell.value = ArrayFormula(v.ref, new)
                    else:
                        cell.value = new
                    fixed += 1
    return fixed


# HGL(25YEAR) aux columns whose WIP-inherited formulas key off the label
# column A: bare INDEX/MATCH in Q/R/S/V, and the product U = T*R.
_HGL25_AUX_INDEX_COLS = ("Q", "R", "S", "V")


def guard_hgl_25year_blank_row_formulas(wb):
    """Blank the HGL(25YEAR) aux columns on blank label rows.

    Q/R/S/V inherit bare INDEX/MATCH on the label column from the WIP and
    U is =T*R, so every unused row (blank A) surfaced #N/A / #VALUE! —
    noise a reviewer could mistake for a broken sheet once the surrounding
    #NAME? was fixed. T and the check columns already guard on A; wrap the
    remaining five the same way. Idempotent: already-guarded formulas are
    left alone."""
    if "HGL(25YEAR)" not in wb.sheetnames:
        return 0
    ws = wb["HGL(25YEAR)"]
    guarded = 0
    for r in range(HGL_DATA_START, HGL_DATA_END + 1):
        for col in _HGL25_AUX_INDEX_COLS:
            v = ws[f"{col}{r}"].value
            if isinstance(v, str) and v.startswith("=INDEX("):
                ws[f"{col}{r}"].value = f'=IF($A{r}="","",{v[1:]})'
                guarded += 1
        u = ws[f"U{r}"].value
        if isinstance(u, str) and re.fullmatch(rf"=T{r}\*R{r}", u):
            # ""*"" is #VALUE!, so U needs its own guard even once T and R
            # are blank-safe.
            ws[f"U{r}"].value = f'=IF($A{r}="","",T{r}*R{r})'
            guarded += 1
    return guarded


# ------------------------------------------------------------------
# 2026-12-04 basic-layout standard: basic-only display columns.
#
# The user's Excel edit to template_basic inserted two read-out columns
# right after "Manning Velocity (VF)" on STORM DRAIN COMPS:
#   "Partial Flow Velocity (fs)" (=V of the partial-flow block) and
#   "Depth (in)"                 (=Y of the partial-flow block * 12).
# Every hard-coded post-Path-A letter in this builder predates them, so
# main() strips them from the source first (the rest of the pipeline then
# sees the layout it was written for), and re-inserts them after the
# advanced build at the same semantic spot: right after the advanced
# "Manning Velocity (VF)" column. Their formulas are re-pointed by row-8
# header, so in advanced they read the shape-aware partial-flow block.
# ------------------------------------------------------------------

BASIC_DISPLAY_ANCHOR = "Manning Velocity (VF)"
BASIC_DISPLAY_HEADERS = ("Partial Flow Velocity (fs)", "Depth (in)")


def _sdc_header_cols(ws, row=8, max_col=120):
    out = {}
    for c in range(1, max_col + 1):
        v = ws.cell(row=row, column=c).value
        if isinstance(v, str) and v.strip():
            out.setdefault(v.strip(), []).append(c)
    return out


def _find_display_block(ws):
    """Return (first_col, count) of the display columns, or None."""
    hdr = _sdc_header_cols(ws)
    anchor = hdr.get(BASIC_DISPLAY_ANCHOR)
    if not anchor:
        return None
    at = anchor[0] + 1
    for i, name in enumerate(BASIC_DISPLAY_HEADERS):
        v = ws.cell(row=8, column=at + i).value
        if not (isinstance(v, str) and v.strip() == name):
            return None
    return at, len(BASIC_DISPLAY_HEADERS)


def _iter_formula_cells(wb):
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if isinstance(v, ArrayFormula):
                    yield ws, cell, v.text
                elif isinstance(v, str) and v.startswith("="):
                    yield ws, cell, v


def _sdc_refs_into(wb, lo, hi, skip_cols=()):
    """List formula cells holding an SDC ref whose column is in [lo, hi]."""
    import openpyxl.utils as _u
    hits = []
    for ws, cell, text in _iter_formula_cells(wb):
        if ws.title == SDC_SHEET and cell.column in skip_cols:
            continue
        for rx in (_PATH_A_CELL_REF_RE, _PATH_A_WCOL_REF_RE):
            for m in rx.finditer(text):
                sheet = m.group("sheet")
                tgt = sheet.strip("'") if sheet else ws.title
                if tgt.lower() != SDC_SHEET.lower():
                    continue
                cols = [m.group("col1")]
                if m.groupdict().get("col2"):
                    cols.append(m.group("col2"))
                if any(lo <= _u.column_index_from_string(c) <= hi
                       for c in cols):
                    hits.append(f"{ws.title}!{cell.coordinate}")
    return hits


def _shift_sdc_refs_outside_strings(text, local_sheet, insert_at, amount):
    """`_shift_refs_to_sdc` applied only outside "..." string literals.
    The bare ref regex has no left word boundary, so inside a literal
    like "DATA3!$B$" it reads ATA3 as a cell and rewrites it to ATC3."""
    parts = re.split(r'("(?:[^"]|"")*")', text)
    return "".join(
        p if i % 2 else _shift_refs_to_sdc(p, local_sheet,
                                           insert_at=insert_at, amount=amount)
        for i, p in enumerate(parts))


def _move_sdc_columns(wb, at, delta):
    """Insert (delta>0) or delete (delta<0) whole SDC columns at `at` and
    re-point every formula, array-formula ref and the Table4 ref. Sheet
    metadata (merges, CF, DV, <col> widths) is fixed post-save by
    `_move_sdc_metadata_xml`. Returns the removed TableColumn entries
    on delete so they can be put back."""
    import openpyxl.utils as _u
    ws = wb[SDC_SHEET]
    k = abs(delta)
    if delta < 0:
        bad = _sdc_refs_into(wb, at, at + k - 1, skip_cols=range(at, at + k))
        if bad:
            raise RuntimeError(f"cannot drop SDC cols {at}..{at+k-1}: "
                               f"referenced by {bad[:5]}")
        ws.delete_cols(at, k)
        shift_from, amount = at + k, -k
    else:
        ws.insert_cols(at, k)
        shift_from, amount = at, k
    _shift_array_formula_refs(ws, shift_from, amount)
    for w, cell, text in list(_iter_formula_cells(wb)):
        new = _shift_sdc_refs_outside_strings(text, w.title, shift_from,
                                              amount)
        if new != text:
            v = cell.value
            cell.value = (ArrayFormula(v.ref, new)
                          if isinstance(v, ArrayFormula) else new)
    removed = []
    for tbl in ws.tables.values():
        m = re.match(r"^([A-Z]+)(\d+):([A-Z]+)(\d+)$", tbl.ref)
        if not m:
            continue
        sc, sr, ec, er = m.groups()
        s, e = (_u.column_index_from_string(sc),
                _u.column_index_from_string(ec))
        if at > e + (1 if delta > 0 else 0):
            continue
        pos = at - s
        cols = list(tbl.tableColumns)
        if delta < 0:
            removed = cols[pos:pos + k]
            del cols[pos:pos + k]
        tbl.tableColumns = cols
        tbl.ref = f"{sc}{sr}:{_u.get_column_letter(e + delta)}{er}"
    return removed


def _move_sdc_metadata_xml(path, at, delta, new_cols=()):
    """Post-save companion to `_move_sdc_columns` (any sign). Shifts
    mergeCells, CF/DV sqrefs and their formulas, and <col> ranges on the
    SDC sheet part. On delete, ranges shrink and fully-deleted ones drop.
    On insert, `new_cols` (list of {"width", "hidden"} dicts, one per
    inserted column) become explicit <col> entries and any straddling
    <col> range is split around them instead of widened."""
    import os
    import shutil
    import tempfile
    import zipfile
    from openpyxl.utils import column_index_from_string as _ci

    k = abs(delta)

    def map_range(a, b):
        if delta > 0:
            na = a + k if a >= at else a
            nb = b + k if b >= at else b
            return na, nb
        na = a if a < at else (at if a < at + k else a - k)
        nb = b if b < at else (at - 1 if b < at + k else b - k)
        return (na, nb) if na <= nb else None

    def map_a1_range(rng):
        parts = rng.split(":")
        ms = [re.match(r"^(\$?)([A-Z]+)(\$?)(\d+)$", p) for p in parts]
        if not all(ms):
            return rng
        a = _ci(ms[0].group(2))
        b = _ci(ms[-1].group(2))
        r = map_range(a, b)
        if r is None:
            return None
        out = [f"{m.group(1)}{get_column_letter(c)}{m.group(3)}{m.group(4)}"
               for m, c in zip(ms, (r if len(ms) == 2 else r[:1]))]
        return ":".join(out)

    def map_sqref(sq):
        kept = [x for x in (map_a1_range(p) for p in sq.split()) if x]
        return " ".join(kept)

    with zipfile.ZipFile(path, "r") as z:
        names = z.namelist()
        payloads = {n: z.read(n) for n in names}
    wb_xml = payloads["xl/workbook.xml"].decode("utf-8")
    rels = payloads["xl/_rels/workbook.xml.rels"].decode("utf-8")
    rid = None
    for m in re.finditer(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"',
                         wb_xml):
        if m.group(1) == SDC_SHEET:
            rid = m.group(2)
    target = None
    for m in re.finditer(r'<Relationship [^>]*/>', rels):
        tag = m.group(0)
        i = re.search(r'Id="([^"]+)"', tag)
        t = re.search(r'Target="([^"]+)"', tag)
        if i and t and i.group(1) == rid:
            target = "xl/" + t.group(1).lstrip("/").removeprefix("xl/")
    if target is None:
        raise RuntimeError("SDC sheet part not found")
    xml = payloads[target].decode("utf-8")

    xml = re.sub(r'<mergeCell ref="([^"]+)"/>',
                 lambda m: (f'<mergeCell ref="{map_a1_range(m.group(1))}"/>'
                            if map_a1_range(m.group(1)) else ""), xml)
    xml = re.sub(r'<mergeCells count="\d+"',
                 lambda m: f'<mergeCells count="{xml.count("<mergeCell ref=")}"',
                 xml)
    shift_from, amount = (at, k) if delta > 0 else (at + k, -k)
    xml = re.sub(
        r'<(conditionalFormatting|dataValidation)\b.*?</\1>',
        lambda blk: re.sub(
            r'(<formula[12]?>)(.*?)(</formula[12]?>)',
            lambda f: f.group(1) + _shift_sdc_refs_outside_strings(
                f.group(2), SDC_SHEET, shift_from, amount) + f.group(3),
            blk.group(0), flags=re.S),
        xml, flags=re.S)
    xml = re.sub(r'(<conditionalFormatting sqref=")([^"]+)(")',
                 lambda m: m.group(1) + map_sqref(m.group(2)) + m.group(3),
                 xml)
    xml = re.sub(r'(<dataValidation [^>]*?sqref=")([^"]+)(")',
                 lambda m: m.group(1) + map_sqref(m.group(2)) + m.group(3),
                 xml)

    XFD = 16384

    def rebuild_cols(m):
        tags = re.findall(r'<col [^>]*/>', m.group(0))
        out = []
        for tag in tags:
            mi = int(re.search(r'min="(\d+)"', tag).group(1))
            ma = int(re.search(r'max="(\d+)"', tag).group(1))
            sentinel = ma == XFD

            def emit(a, b):
                t = re.sub(r'min="\d+"', f'min="{a}"', tag)
                t = re.sub(r'max="\d+"', f'max="{b}"', t)
                out.append((a, t))
            if delta > 0 and new_cols and mi < at <= ma:
                emit(mi, at - 1)
                emit(at + k, XFD if sentinel else ma + k)
                continue
            r = map_range(mi, ma)
            if r is None:
                continue
            a, b = r
            emit(a, XFD if sentinel else b)
        for i, spec in enumerate(new_cols):
            c = at + i
            attrs = f'min="{c}" max="{c}" width="{spec["width"]}" customWidth="1"'
            if spec.get("hidden"):
                attrs += ' hidden="1"'
            out.append((c, f"<col {attrs}/>"))
        out.sort(key=lambda x: x[0])
        return "<cols>" + "".join(t for _, t in out) + "</cols>"
    xml = re.sub(r'<cols>.*?</cols>', rebuild_cols, xml, flags=re.S)

    payloads[target] = xml.encode("utf-8")
    fd, tmp = tempfile.mkstemp(suffix=".xlsx",
                               dir=os.path.dirname(os.path.abspath(path)))
    os.close(fd)
    try:
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as out:
            for n in names:
                out.writestr(n, payloads[n])
        shutil.move(tmp, path)
    except Exception:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def strip_basic_display_columns(src, tmp_path):
    """Copy `src` to `tmp_path` without the basic-only display columns.
    Returns the captured columns (None if `src` has none)."""
    import copy
    import shutil
    wb = openpyxl.load_workbook(src, data_only=False)
    ws = wb[SDC_SHEET]
    block = _find_display_block(ws)
    if block is None:
        shutil.copyfile(src, tmp_path)
        return None
    at, k = block
    cols = []
    for i in range(k):
        c = at + i
        letter = get_column_letter(c)
        # Excel groups equal-width columns into one <col min max> range,
        # which openpyxl keys by the range's first letter only.
        dim = next((d for d in ws.column_dimensions.values()
                    if d.min and d.max and d.min <= c <= d.max), None)
        cells = {}
        for r in range(1, PIPE_DATA_ROW_END + 1):
            cell = ws.cell(row=r, column=c)
            if cell.value is None and not cell.has_style:
                continue
            v = cell.value
            cells[r] = {
                "value": v.text if isinstance(v, ArrayFormula) else v,
                "font": copy.copy(cell.font),
                "fill": copy.copy(cell.fill),
                "border": copy.copy(cell.border),
                "alignment": copy.copy(cell.alignment),
                "number_format": cell.number_format,
            }
        cols.append({
            "header": ws.cell(row=8, column=c).value,
            "basic_letter": letter,
            "width": dim.width if dim and dim.width else 13.0,
            "hidden": bool(dim.hidden) if dim else False,
            "cells": cells,
        })
    # Header -> basic column, so data formulas can be re-pointed by name.
    basic_hdr = _sdc_header_cols(ws)
    removed = _move_sdc_columns(wb, at, -k)
    wb.save(tmp_path)
    _move_sdc_metadata_xml(tmp_path, at, -k)
    return {"cols": cols, "basic_hdr": basic_hdr, "table_cols": removed}


def _translate_by_header(formula, basic_hdr, adv_hdr):
    """Re-point local col refs from basic letters to the advanced column
    carrying the same row-8 header. Fails loudly on a header that is
    missing or ambiguous in either layout."""
    import openpyxl.utils as _u
    by_col = {}
    for name, cs in basic_hdr.items():
        for c in cs:
            by_col.setdefault(c, []).append(name)

    def rep(m):
        if m.group("sheet"):
            return m.group(0)
        out = []
        for key in ("1", "2"):
            col = m.groupdict().get("col" + key)
            if not col:
                continue
            names = by_col.get(_u.column_index_from_string(col), [])
            if len(names) != 1 or names[0] not in basic_hdr \
                    or len(basic_hdr[names[0]]) != 1:
                raise RuntimeError(f"basic col {col} has no unique header")
            adv = adv_hdr.get(names[0]) or adv_hdr.get(
                {"D": "D (in)"}.get(names[0], names[0]))
            if not adv or len(adv) != 1:
                raise RuntimeError(f"header {names[0]!r} not unique in "
                                   f"advanced: {adv}")
            out.append(m.group("abs_col" + key) + get_column_letter(adv[0])
                       + m.group("abs_row" + key) + m.group("row" + key))
        return ":".join(out)
    return _PATH_A_CELL_REF_RE.sub(rep, formula)


def reinsert_basic_display_columns(dst, captured):
    """Put the captured display columns back into the built advanced file,
    right after its "Manning Velocity (VF)" column."""
    from openpyxl.worksheet.table import TableColumn
    from openpyxl.styles import Alignment as _Al
    wb = openpyxl.load_workbook(dst, data_only=False)
    ws = wb[SDC_SHEET]
    anchor = _sdc_header_cols(ws).get(BASIC_DISPLAY_ANCHOR)
    if not anchor:
        raise RuntimeError(f"advanced SDC has no {BASIC_DISPLAY_ANCHOR!r}")
    at = anchor[0] + 1
    k = len(captured["cols"])
    _move_sdc_columns(wb, at, k)
    adv_hdr = _sdc_header_cols(ws)
    for i, col in enumerate(captured["cols"]):
        c = at + i
        for r, spec in col["cells"].items():
            cell = ws.cell(row=r, column=c)
            v = spec["value"]
            if isinstance(v, str) and v.startswith("=") \
                    and r >= PIPE_DATA_ROW_START:
                v = _translate_by_header(v, captured["basic_hdr"], adv_hdr)
            cell.value = v
            cell.font = spec["font"]
            cell.fill = spec["fill"]
            cell.border = spec["border"]
            cell.alignment = spec["alignment"]
            cell.number_format = spec["number_format"]
    # Table4 gets fresh column entries at the same position. Fresh ids
    # (the padder already reused the basic ids) and no calculated-column
    # formula: the cell formulas above are the source of truth.
    for tbl in ws.tables.values():
        m = re.match(r"^([A-Z]+)(\d+):([A-Z]+)(\d+)$", tbl.ref)
        s = openpyxl.utils.column_index_from_string(m.group(1))
        cols = list(tbl.tableColumns)
        if at - s > len(cols):
            continue
        next_id = max(tc.id for tc in cols) + 1
        names = {tc.name for tc in cols}
        new = []
        for i in range(k):
            name = f"PF_Display_{i + 1}"
            while name in names:
                name += "_"
            new.append(TableColumn(id=next_id + i, name=name))
        cols[at - s:at - s] = new
        tbl.tableColumns = cols
    _fix_downstream_str_type_vlookup_index(wb)
    wb.save(dst)
    _move_sdc_metadata_xml(
        dst, at, k,
        new_cols=[{"width": c["width"], "hidden": c["hidden"]}
                  for c in captured["cols"]])
    return at


def main(src, dst):
    import os
    import tempfile
    fd, stripped = tempfile.mkstemp(suffix=".xlsx")
    os.close(fd)
    try:
        captured = strip_basic_display_columns(src, stripped)
        _main_pipeline(stripped, dst)
    finally:
        os.remove(stripped)
    if captured:
        reinsert_basic_display_columns(dst, captured)
    print(f"wrote {dst}")


def _main_pipeline(src, dst):
    wb = openpyxl.load_workbook(src, data_only=False)
    add_config_sheet(wb)
    rewire_junction_angle_rule(wb)
    add_hgl_crown_ceiling_checks(wb)
    annotate_hgl_method(wb)
    add_u7_small_area_tc_lookup(wb)
    annotate_equations_sheet(wb)
    wire_hgl_method(wb)
    # Snapshot whether add_pipe_shape_columns will actually insert_cols on
    # this run. Its own guard is N8 == "Pipe Shape" — same signal that
    # tells us whether the sheet3 metadata shifter has work to do.
    sdc_needs_shift = (
        "STORM DRAIN COMPS" in wb.sheetnames
        and wb["STORM DRAIN COMPS"]["N8"].value != "Pipe Shape"
    )
    add_pipe_shape_columns(wb)
    add_data3_sheet(wb)        # <-- Spec 7b Slice A
    repair_table_column_definitions(wb)  # <-- must run after any insert_cols
    label_partial_flow_block(wb)  # <-- Spec 7c Task 7: row-8 labels only
    guard_hgl_25year_blank_row_formulas(wb)
    enable_iterative_calculation(wb)
    # Last pass before save: every future function must carry its _xlfn.
    # prefix in the stored text or Excel loads it as #NAME?. Covers both
    # builder-written formulas and text inherited from the WIP.
    normalize_future_function_prefixes(wb)
    wb.save(dst)
    # Post-save: fix sheet3 metadata that openpyxl.insert_cols left stale.
    # Only runs on the same build invocations that actually performed the
    # insert, so the shifter stays idempotent across re-runs.
    if sdc_needs_shift:
        _shift_sdc_sheet_metadata(dst, insert_at=PATH_A_INSERT_AT,
                                  shift_by=PATH_A_SHIFT_BY)
    # Transition checks (spec 2026-12-03): three SDC columns at BO/BP/BQ
    # (BQ/BR/BS in the final file, after main() re-inserts the basic
    # display columns) for match-crown + min-invert-drop warnings. Helper is shared with
    # the one-shot basic-template patcher. Must run AFTER
    # _shift_sdc_sheet_metadata so our new BQ conditional-formatting range
    # isn't itself shifted to BT by the sheet3 metadata rewriter.
    from transition_checks import insert_transition_check_columns
    wb2 = openpyxl.load_workbook(dst, data_only=False)
    insert_transition_check_columns(
        wb2["STORM DRAIN COMPS"],
        {
            "fromId": "A", "toId": "B", "height": "O",
            "usInvert": "S", "dsInvert": "T",
            "newStartCol": "BO",
        },
    )
    fix_ex_i3_outbound_invert(wb2["STORM DRAIN COMPS"])
    wb2.save(dst)


# 2026-12-04 follow-up 2: GEO-014 surfaced a real 0.04 ft invert drop at
# EX-I-3 (inbound I-5 dsInv 71.41, outbound usInv 71.3677), below the
# PGCo G-14/15 + MCDOT §4.2.4(2)(a) 0.1 ft hard minimum. Lower the
# outbound usInv to 71.30 -> 0.11 ft drop (clears the fail floor without
# riding the 1e-6 EPS; still a GEO-014 warn < 0.2 ft). Outbound slope
# over 32.31 ft goes 1.01% -> 0.80%. Patched here so basic stays
# untouched (WIP_SHA256 pin unchanged). Located by (From, To), not row.
EX_I3_OUTBOUND = ("EX-I-3", "CULVERT")
EX_I3_OUTBOUND_US_INV = 71.30


def fix_ex_i3_outbound_invert(ws):
    for r in range(PIPE_DATA_ROW_START, PIPE_DATA_ROW_END + 1):
        if (ws[f"A{r}"].value, ws[f"B{r}"].value) == EX_I3_OUTBOUND:
            assert ws["S8"].value == "U/S Invert Elevation", ws["S8"].value
            ws[f"S{r}"].value = EX_I3_OUTBOUND_US_INV
            return
    raise RuntimeError(f"pipe {EX_I3_OUTBOUND} not found on SDC")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: build_golden.py <wip_source.xlsx> <golden_output.xlsx>",
              file=sys.stderr)
        sys.exit(2)
    main(sys.argv[1], sys.argv[2])
