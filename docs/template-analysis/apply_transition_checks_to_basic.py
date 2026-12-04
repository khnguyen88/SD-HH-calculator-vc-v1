"""One-shot patcher: inserts the transition-check columns into
docs/calc-templates/template_basic.xlsx and saves in place.

Applied 2026-12-04. Columns go at BL-BN, not the first free column
(BE): build_golden.py's Path A pass shifts every SDC column >= O by +3,
so BL-BN land at BO-BQ on advanced, exactly where build_golden's
transition-check hook writes them. The hook then rewrites identical
formulas and its CF guard sees the (shifted) rules already present.
At BE they would land on BH-BJ, colliding with the Spec 7 helpers at
BI/BJ/BK. The BE-BK gap on basic is intentional.

2026-12-04 later: the basic-layout standard inserted two display columns
at W/X, so on today's basic these columns sit at BN-BP. build_golden
strips W/X before Path A (BN-BP -> BL-BN -> BO-BQ) and re-inserts them
after, so final advanced has them at BQ-BS. Do not re-run this script.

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
    "newStartCol": "BL",  # +3 Path A shift -> BO on advanced
}


def main():
    wb = openpyxl.load_workbook(BASIC, data_only=False)
    insert_transition_check_columns(wb["STORM DRAIN COMPS"], BASIC_MAP)
    wb.save(BASIC)
    print(f"Patched {BASIC}")


if __name__ == "__main__":
    main()
