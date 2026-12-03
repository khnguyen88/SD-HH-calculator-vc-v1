"""Insert Crown Drop / Invert Drop / Transition Status columns into a
STORM DRAIN COMPS sheet. Pure formula generation — no engine involvement.
Shared by build_golden.py (advanced template) and the one-shot
apply_transition_checks_to_basic.py patcher.

The helper takes a column_map so it works against both pre- and post-
Spec-7 layouts without shape branching. Crown is invert + height/12 for
all shapes per Spec 7 Path A (height lives in `O` on advanced, `N` on
basic — both represent the governing vertical dimension)."""

from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import PatternFill

HEADER_ROW = 8
DATA_ROW_FIRST = 10
DATA_ROW_LAST = 98

AMBER_FILL = PatternFill(start_color="FFE7A33F", end_color="FFE7A33F", fill_type="solid")
RED_FILL = PatternFill(start_color="FFD94F4F", end_color="FFD94F4F", fill_type="solid")

HEADERS = {
    "crownDrop": "Crown Drop (ft)",
    "invertDrop": "Invert Drop (ft)",
    "status": "Transition Status",
}


def _cols_after(start_col):
    """Return (crown_col, drop_col, status_col) as three consecutive
    column letters beginning at start_col. Supports two-letter column
    letters only (sufficient for our use)."""
    from openpyxl.utils import column_index_from_string, get_column_letter
    i = column_index_from_string(start_col)
    return (get_column_letter(i),
            get_column_letter(i + 1),
            get_column_letter(i + 2))


def _crown_drop_formula(column_map, row):
    """Generate the Crown Drop formula for one data row.

    Crown Drop = inbound D/S crown - outbound U/S crown.
    Positive = outbound is lower = OK (match-crown satisfied).
    Negative = crown rises at the transition.

    Crown = invert + height/12 for all pipe shapes (Spec 7 Path A).
    Outbound pipe is found by MATCH(toId, fromId-column, 0)."""
    inv = column_map["usInvert"]
    ds = column_map["dsInvert"]
    h = column_map["height"]
    f = column_map["fromId"]
    t = column_map["toId"]
    inbound_crown = f"({ds}{row}+{h}{row}/12)"
    outbound_inv = f"INDEX(${inv}:${inv},MATCH({t}{row},${f}:${f},0))"
    outbound_h = f"INDEX(${h}:${h},MATCH({t}{row},${f}:${f},0))"
    outbound_crown = f"({outbound_inv}+{outbound_h}/12)"
    return f'=IFERROR({inbound_crown}-{outbound_crown},"")'


def _invert_drop_formula(column_map, row):
    """Generate the Invert Drop formula for one data row.

    Invert Drop = inbound D/S invert - outbound U/S invert.
    Positive = standard drop down into the next pipe."""
    inv = column_map["usInvert"]
    ds = column_map["dsInvert"]
    f = column_map["fromId"]
    t = column_map["toId"]
    outbound = f"INDEX(${inv}:${inv},MATCH({t}{row},${f}:${f},0))"
    return f'=IFERROR({ds}{row}-{outbound},"")'


# Thresholds — must match T.invertDropMinWarnFt / T.invertDropMinFailFt
# in qa-qc-checker/lib/qaqc-rules.js. If these change, update both
# surfaces plus docs/template-analysis/qaqc-rule-citations.md.
INVERT_DROP_WARN_FT = 0.2
INVERT_DROP_FAIL_FT = 0.1


def _status_formula(column_map, row):
    """Generate the Transition Status formula for one data row.

    Reads BO{r} (crown drop) and BP{r} (invert drop) and emits:
      - ""                                            on outfall (BP is "")
      - "FAIL: drop X < 0.1 ft[; crown rises Y ft]"   drop < 0.1
      - "warn: drop X < 0.2 ft[; crown rises Y ft]"   0.1 <= drop < 0.2
      - "warn: crown rises Y ft"                      drop OK, crown < 0
      - "OK"                                          both OK
    """
    crown_col, drop_col, _ = _cols_after(column_map["newStartCol"])
    bo = f"{crown_col}{row}"
    bp = f"{drop_col}{row}"
    drop_piece = (
        f'IF({bp}<{INVERT_DROP_FAIL_FT},'
        f'"FAIL: drop "&TEXT({bp},"0.00")&" < 0.1 ft",'
        f'IF({bp}<{INVERT_DROP_WARN_FT},'
        f'"warn: drop "&TEXT({bp},"0.00")&" < 0.2 ft",""))'
    )
    crown_piece = (
        f'IF({bo}<0,'
        f'"; crown rises "&TEXT(-{bo},"0.00")&" ft","")'
    )
    combined = f'({drop_piece})&({crown_piece})'
    return (
        f'=IF(NOT(ISNUMBER({bp})),"",'
        f'IF(AND({bp}>={INVERT_DROP_WARN_FT},{bo}>=0),"OK",'
        f'IF(LEFT({combined},2)="; ",'
        f'"warn: crown rises "&TEXT(-{bo},"0.00")&" ft",'
        f'{combined})))'
    )


def _add_status_conditional_formatting(sheet, status_col):
    """Amber fill on cells starting with 'warn:'; red on 'FAIL:'.
    FormulaRule's anchor is the range's top-left cell.

    Idempotent: scans existing CF rules on the status range and skips
    insertion if a rule with the same formula text already exists.
    This matters because build_golden.py reopens and re-saves the
    workbook, and openpyxl's ConditionalFormatting.add() appends
    without dedup — repeated builds would otherwise accumulate rules
    on the status column."""
    status_range = f"{status_col}{DATA_ROW_FIRST}:{status_col}{DATA_ROW_LAST}"
    warn_formula = f'LEFT(${status_col}{DATA_ROW_FIRST},5)="warn:"'
    fail_formula = f'LEFT(${status_col}{DATA_ROW_FIRST},5)="FAIL:"'

    # Collect existing formula strings on the target status range so a
    # second call on the same sheet is a no-op.
    existing = set()
    for key, rules in sheet.conditional_formatting._cf_rules.items():
        if str(key.sqref) != status_range:
            continue
        for r in rules:
            for f in (r.formula or []):
                existing.add(str(f))

    if warn_formula not in existing:
        sheet.conditional_formatting.add(
            status_range,
            FormulaRule(formula=[warn_formula], fill=AMBER_FILL, stopIfTrue=False),
        )
    if fail_formula not in existing:
        sheet.conditional_formatting.add(
            status_range,
            FormulaRule(formula=[fail_formula], fill=RED_FILL, stopIfTrue=False),
        )


def insert_transition_check_columns(sheet, column_map):
    """Insert the three columns into sheet. column_map must contain
    'fromId', 'toId', 'height', 'usInvert', 'dsInvert', and
    'newStartCol'. All values are column letters on sheet."""
    crown_col, drop_col, status_col = _cols_after(column_map["newStartCol"])
    sheet[f"{crown_col}{HEADER_ROW}"] = HEADERS["crownDrop"]
    sheet[f"{drop_col}{HEADER_ROW}"] = HEADERS["invertDrop"]
    sheet[f"{status_col}{HEADER_ROW}"] = HEADERS["status"]
    for r in range(DATA_ROW_FIRST, DATA_ROW_LAST + 1):
        sheet[f"{crown_col}{r}"] = _crown_drop_formula(column_map, r)
        sheet[f"{drop_col}{r}"] = _invert_drop_formula(column_map, r)
        sheet[f"{status_col}{r}"] = _status_formula(column_map, r)
    _add_status_conditional_formatting(sheet, status_col)
