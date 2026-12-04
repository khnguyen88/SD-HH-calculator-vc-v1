"""One-shot patcher: inserts the transition-check columns into
docs/calc-templates/template_basic.xlsx and saves in place.

STATUS (2026-12-03): committed but NOT YET APPLIED to basic bytes. Running
the script against the current basic layout places new columns at BE-BG
(cols 57-59). build_golden.py's _shift_sdc_sheet_metadata then shifts
them by +3 to BH-BJ on advanced, where they collide with Spec 7 Path A
helpers at BI/BJ/BK (area, R, D_eq) and break golden_built_twice
idempotency. Fixing requires either (a) placing basic's columns at
BL-BN so post-shift they land at BO-BQ (matching advanced's Task-6
hook location) or (b) teaching build_golden to strip transition
columns from the imported basic before applying Spec-7 shifts. Both
are deferred. Advanced is currently patched via build_golden's Task-6
hook; basic stays unpatched until this interaction is resolved.

This script is intentionally NOT an R-step in repair.py. repair.py's
R1-R5 contract is 'undo known WIP defects'; adding feature columns
belongs here, as a one-time template migration."""
import sys
from pathlib import Path

import openpyxl

HERE = Path(__file__).parent
BASIC = HERE.parent / "calc-templates" / "template_basic.xlsx"

sys.path.insert(0, str(HERE))
from transition_checks import insert_transition_check_columns


BASIC_MAP = {
    "fromId": "A",
    "toId": "B",
    "height": "N",
    "usInvert": "P",
    "dsInvert": "Q",
    "newStartCol": "BE",
}


def main():
    wb = openpyxl.load_workbook(BASIC, data_only=False)
    insert_transition_check_columns(wb["STORM DRAIN COMPS"], BASIC_MAP)
    wb.save(BASIC)
    print(f"Patched {BASIC}")


if __name__ == "__main__":
    main()
