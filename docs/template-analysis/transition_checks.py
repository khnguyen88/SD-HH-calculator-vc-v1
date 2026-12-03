"""Insert Crown Drop / Invert Drop / Transition Status columns into a
STORM DRAIN COMPS sheet. Pure formula generation — no engine involvement.
Shared by build_golden.py (advanced template) and the one-shot
apply_transition_checks_to_basic.py patcher.

The helper takes a column_map so it works against both pre- and post-
Spec-7 layouts without shape branching. Crown is invert + height/12 for
all shapes per Spec 7 Path A (height lives in `O` on advanced, `N` on
basic — both represent the governing vertical dimension)."""

HEADER_ROW = 8
DATA_ROW_FIRST = 10
DATA_ROW_LAST = 98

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
