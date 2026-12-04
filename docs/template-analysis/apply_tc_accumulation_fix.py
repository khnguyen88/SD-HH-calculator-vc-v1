"""One-shot patcher: replaces the K-column (cumulative Tc) formula on
STORM DRAIN COMPS from the first-match XLOOKUP form to an all-matches
MAX-of-boolean-multiplication form. Fixes the branching-junction Tc bug
where only a single upstream branch was considered.

Old form (XLOOKUP-based; first upstream match only):
  =IF(E{r}="","",MAX(XLOOKUP(A{r},IF(ROW($B$10:$B$98)=ROW(),"",$B$10:$B$98),
                             $K$10:$K$98+$X$10:$X$98,E{r}),E{r}))

New form (MAX of boolean-masked array; all upstream matches):
  =IF(E{r}="","",MAX(E{r},MAX(($B$10:$B$98=A{r})
                              *(ROW($B$10:$B$98)<>ROW())
                              *($K$10:$K$98+$X$10:$X$98))))

Why boolean multiplication rather than MAX(IF(...)): IF implicitly
intersects its test argument in Excel 365 without CSE, collapsing the
array comparison to a single scalar — the original MAX-of-IF attempt
returned 0 for every upstream join. Boolean multiplication inherently
operates array-wise, so Excel evaluates all 89 elements without any
array-formula entry trick.

The (ROW($B$10:$B$98)<>ROW()) factor excludes the current row so
Excel's static circular-reference detector stays quiet; iterative
calc (already on) resolves the implicit recursion across upstream
rows.

Runs once; after it writes, commit the new basic bytes AND update
WIP_SHA256 in conftest.py."""
import sys
from pathlib import Path

import openpyxl

HERE = Path(__file__).parent
BASIC = HERE.parent / "calc-templates" / "template_basic.xlsx"

FIRST_ROW = 10
LAST_ROW = 98


def new_k_formula(row):
    return (
        f'=IF(E{row}="","",'
        f'MAX(E{row},'
        f'MAX(($B$10:$B$98=A{row})'
        f'*(ROW($B$10:$B$98)<>ROW())'
        f'*($K$10:$K$98+$X$10:$X$98))))'
    )


def main():
    wb = openpyxl.load_workbook(BASIC, data_only=False)
    sdc = wb["STORM DRAIN COMPS"]
    patched = 0
    for r in range(FIRST_ROW, LAST_ROW + 1):
        existing = sdc[f"K{r}"].value
        if not isinstance(existing, str) or not existing.startswith("="):
            continue
        sdc[f"K{r}"] = new_k_formula(r)
        patched += 1
    wb.save(BASIC)
    print(f"Patched K{FIRST_ROW}:K{LAST_ROW} on {BASIC} ({patched} rows rewritten)")


if __name__ == "__main__":
    main()
