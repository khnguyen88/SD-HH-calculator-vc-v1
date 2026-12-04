"""One-shot patcher: replaces the K-column (cumulative Tc) formula on
STORM DRAIN COMPS from the first-match XLOOKUP form to an all-matches
MAX-of-IF form, written as a single-cell CSE ArrayFormula. Fixes the
branching-junction Tc bug where only a single upstream branch was
considered.

Old form (XLOOKUP-based; first upstream match only):
  =IF(E{r}="","",MAX(XLOOKUP(A{r},IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98),
                             $K$10:$K$98+$X$10:$X$98,E{r}),E{r}))

New form (CSE array formula; all upstream matches):
  {=IF(E{r}="","",MAX(E{r},MAX(IF(IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98)=A{r},
                                  $K$10:$K$98+$X$10:$X$98,0))))}

Why CSE (ArrayFormula): Excel 365 applies implicit intersection to
range references inside regular (non-CSE) formulas, collapsing
$B$10:$B$98=A{r} to B{r}=A{r} and returning 0 for the whole MAX.
Previous attempts with MAX(IF(...)) and boolean-multiplication both
failed for this reason. CSE marks the cell as array-context so the
range references propagate through as arrays without collapsing.

HGL column G in this same template already uses CSE ArrayFormula
(see repair.py); K now follows the same pattern. iterative calc is
already on, which resolves the implicit self-reference during recalc.

Runs once; after it writes, commit the new basic bytes AND update
WIP_SHA256 in conftest.py."""
import sys
from pathlib import Path

import openpyxl
from openpyxl.worksheet.formula import ArrayFormula

HERE = Path(__file__).parent
BASIC = HERE.parent / "calc-templates" / "template_basic.xlsx"

FIRST_ROW = 10
LAST_ROW = 98


def new_k_formula_text(row):
    # Formula body WITHOUT the leading "=" — ArrayFormula adds its own.
    return (
        f'=IF(E{row}="","",'
        f'MAX(E{row},'
        f'MAX(IF(IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98)=A{row},'
        f'$K$10:$K$98+$X$10:$X$98,0))))'
    )


def main():
    wb = openpyxl.load_workbook(BASIC, data_only=False)
    sdc = wb["STORM DRAIN COMPS"]
    patched = 0
    for r in range(FIRST_ROW, LAST_ROW + 1):
        existing = sdc[f"K{r}"].value
        if existing in (None, ""):
            continue
        # Single-cell CSE array formula.
        sdc[f"K{r}"] = ArrayFormula(f"K{r}", new_k_formula_text(r))
        patched += 1
    wb.save(BASIC)
    print(f"Patched K{FIRST_ROW}:K{LAST_ROW} on {BASIC} ({patched} rows rewritten)")


if __name__ == "__main__":
    main()
