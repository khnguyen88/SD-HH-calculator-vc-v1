# XLSX housekeeping — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close three xlsx-related HANDOFF items in one coordinated chain — prune the obsolete pre-Path-A backups, execute the K10 `#NAME?` fix, and stop the test suites from dirtying three tracked files.

**Architecture:** Three independent commits land in low-to-high risk order. S1 prunes `docs/template-backups/2026-11-28-pre-path-A-migration/` and updates stale guide text. S2 is owned by `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md` and runs verbatim. S3 fixes three dirty-file root causes (absolute path in `pass_a.json`, openpyxl non-idempotent WIP rewrite via session-teardown restore, and a stale qaqc fixture now regenerated against the post-K10 golden).

**Tech Stack:** openpyxl + pytest for the Python side, Node + xlsx for `make-broken.js`, Git for state management, PowerShell COM only within the K10 sub-plan.

**Spec:** `docs/superpowers/specs/2026-11-30-xlsx-housekeeping-design.md`

**Prerequisite:** none. Independent of 7c. K10 plan is the one hard dependency, but it's already written and self-contained.

---

## Orientation — read before Task 1

### Repo invariants this plan must honor

- `docs/template_wip_new.xlsx` is dirty by design DURING a test run. The Spec-1 contract is that `repair.py` rewrites it. The fix here is at session **teardown**, not by rejecting the rewrite.
- `docs/template-analysis/fixtures/robust_minimal.xlsx` and
  `docs/template_wip_new_pre-repair.xlsx` are **active test inputs**. Do not touch.
- `WIP_SHA256` in `docs/template-analysis/conftest.py` is the drift signal when someone intentionally edits WIP. It stays.
- No LLM attribution in any commit message (`Co-Authored-By: Claude`, "Generated with Claude", etc.).
- No pushing without explicit per-occasion permission. Commit locally; do not touch origin.
- `CLAUDE.md` stays under 200 lines and is gitignored.
- Characterization baseline `tests/baseline/engine-baseline.json` must not move.

### Current dirty-file snapshot (verified 2026-11-30)

```
 M docs/template-analysis/pass_a.json           -- abs path in "source"
 M docs/template_wip_new.xlsx                   -- test-run xlsx metadata drift
 M qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx  -- stale regen from ea77ce9-era golden
```

### Files

| File | Role in this plan |
|---|---|
| `docs/template-backups/2026-11-28-pre-path-A-migration/` (dir, 6 xlsx) | Deleted in Task 1. |
| `docs/qaqc-checker-guide.md` | Known-limitations section rewritten in Task 1. |
| `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md` | Executed verbatim as Task 2's sub-sequence. |
| `docs/template-analysis/extract.py` | `source` write in `main()` becomes repo-relative (Task 3). |
| `docs/template-analysis/pass_a.json` | Regenerated with relative source (Task 3). |
| `docs/template-analysis/conftest.py` | `_wip_snapshot` autouse fixture gains teardown restore (Task 3). |
| `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` | Regenerated via `make-broken.js` against post-K10 golden (Task 3). |
| `docs/HANDOFF.md` | Updated per Task 1, Task 2 sub-sequence, and Task 3. |

---

## Task 1: Prune the pre-Path-A backup directory and fix stale guide text

**Files:**
- Remove: `docs/template-backups/2026-11-28-pre-path-A-migration/` (6 files, via `git rm -r`).
- Modify: `docs/qaqc-checker-guide.md` — "Known limitations" section (lines ~79–92).
- Modify: `docs/HANDOFF.md` — §7 housekeeping, add a line that the backup dir was pruned.

- [ ] **Step 1: Verify no uncommitted work in the backup directory**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --short docs/template-backups/2026-11-28-pre-path-A-migration/
```

Expected: empty output. If any file shows `M`, **stop** — someone's in-progress diff is about to be deleted.

- [ ] **Step 2: Verify no source file references any of the 6 backup files**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -rn "template-backups" --include="*.py" --include="*.js" --include="*.mjs" --include="*.html"
```

Expected: no matches (the two matches already surveyed are in `.md` files only — `HANDOFF.md` and `qaqc-checker-guide.md`).

If a `*.py|*.js|*.mjs|*.html` reference appears, **stop** — a test consumes a backup. Reopen the spec.

- [ ] **Step 3: Remove the backup directory**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git rm -r docs/template-backups/2026-11-28-pre-path-A-migration/
```

Expected output names all 6 files (`template_golden.xlsx`, `template_wip_new.xlsx`, `template_wip_new_pre-repair.xlsx`, `template_golden_path_A.xlsx`, `template_golden_path_B.xlsx`, `template_golden_POST_fix.xlsx`).

- [ ] **Step 4: Rewrite the "Known limitations" bullet in the QA/QC guide**

Open `docs/qaqc-checker-guide.md` and replace the `GEO-007` / `GEO-010` bullet (approximately lines 81–92; currently starts with "**Outfall termination (`GEO-007`, `GEO-010`).**"). Replace with:

```markdown
- **Outfall termination (`GEO-007`, `GEO-010`).** Blank **To Structure**
  on a pipe is treated as an outfall sentinel (terminating at open water,
  a culvert, or outside the mapped submittal). `GEO-007` passes in that
  case. `GEO-010` is `warn` on multi-outfall networks — common in
  multi-basin designs — and only `fail`s when zero outfalls exist, which
  is a real network-closure error. Rules relaxed in commit `73437cb`.
```

- [ ] **Step 5: Update HANDOFF §7 with a cleared line for the pruned dir**

In `docs/HANDOFF.md`, under the "Cleared on 2026-11-29:" subsection of §7, add a new "Cleared on 2026-11-30:" subsection *above* the "Still open:" marker and insert this bullet:

```markdown
Cleared on 2026-11-30:

- `docs/template-backups/2026-11-28-pre-path-A-migration/` is removed
  (6 xlsx files). Spec 7b Path A is merged, pushed, deployed, and
  verified end-to-end; no test referenced any of the 6 files; the one
  doc reference in `qaqc-checker-guide.md` described a limitation
  already fixed in `73437cb` and has been rewritten. History retains
  the bytes if ever needed.
```

- [ ] **Step 6: Run the Node test suite as a smoke check**

The backup prune cannot affect test behavior (nothing consumes those bytes), but verify.

```bash
cd qa-qc-checker/qaqc-tests
npm test
```

Expected: `104 pass / 0 fail` (unchanged from the HANDOFF-recorded baseline).

If anything fails, **stop** — the prune hit something the survey missed.

- [ ] **Step 7: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template-backups docs/qaqc-checker-guide.md docs/HANDOFF.md
git commit -m "chore(docs): prune pre-Path-A backup dir + fix stale guide text

The 6 xlsx files under docs/template-backups/2026-11-28-pre-path-A-migration/
were the safety net for Spec 7b Path A, which is merged, pushed, deployed
and verified end-to-end. No test referenced any of them; the only doc
reference in qaqc-checker-guide.md described a GEO-007/010 limitation
that was already fixed in 73437cb, so the paragraph is rewritten to
reflect current behavior. History retains the bytes.

Closes one line of HANDOFF §7 housekeeping."
```

---

## Task 2: Execute the K10 `#NAME?` fix

**Files owned by `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`:**
- Modify: `docs/template-analysis/build_golden.py`
- Modify: `docs/template-analysis/test_build_golden.py`
- Regenerate: `docs/template_golden.xlsx`
- Modify: `docs/HANDOFF.md`

The K10 plan is executed verbatim as a sub-sequence. Do not restate its steps here; open the plan file and follow it task-by-task. Return to this plan (Task 3) when the K10 plan's §Done-when conditions are all met.

- [ ] **Step 1: Verify the K10 plan is present and current**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
test -f docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md && echo OK
```

Expected: `OK`.

- [ ] **Step 2: Execute K10 Task 1 (diagnostic confirmation)**

Follow the K10 plan's "Task 1: Nail down the exact failure and confirm the fix pattern" steps 1–5. This writes a throwaway diagnostic, runs it, runs the PowerShell COM verifier, and deletes the diagnostic. **No commit.**

Expected per K10 plan: `K10 text: #NAME?` from the COM verifier. If instead K10 evaluates to a number, **stop** — the bug is already fixed; close out per the K10 plan's Task 1 Step 3 guidance.

- [ ] **Step 3: Execute K10 Task 2 (the fix)**

Follow the K10 plan's "Task 2: Add the K-column rewrite to `build_golden.py`" steps 1–7. This writes the failing test, extends `build_golden.py`, regenerates the golden, runs the full pytest suite, and commits.

Expected per K10 plan: one new commit on `main` with the K-column rewrite, pytest reports `127 passed, 5 skipped`.

- [ ] **Step 4: Execute K10 Task 3 (Excel COM verification)**

Follow the K10 plan's "Task 3: End-to-end Excel verification" steps 1–4. Writes a throwaway PowerShell COM verifier, runs it, deletes it. **No commit.**

Expected per K10 plan: `PASS` with K10 evaluating to `10`, and L/M/X/AY10 all non-error.

- [ ] **Step 5: Execute K10 Task 4 (HANDOFF update)**

Follow the K10 plan's "Task 4: Update handoff and close the item" steps 1–2. One commit updating `docs/HANDOFF.md` to mark the K10 item closed with the resolving commit SHA.

Expected: two commits total on `main` from Task 2 (K10 fix + K10 handoff).

- [ ] **Step 6: Confirm pytest green and baseline unmoved before continuing to Task 3**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd docs/template-analysis && python -m pytest
```

Expected: `127 passed, 5 skipped` (or more if parallel work added tests). The pre-existing `UserWarning` about WIP SHA drift is still expected — do not react to it.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
```

Expected: `68fc63b` (unchanged). If this moves, **stop** — a K10 side effect reached the engine, which should be impossible.

---

## Task 3: Fix the three dirty-file root causes

**Files:**
- Modify: `docs/template-analysis/extract.py` (one import added, one line changed in `main()`).
- Regenerate: `docs/template-analysis/pass_a.json` (new relative `source` value).
- Modify: `docs/template-analysis/conftest.py` (`_wip_snapshot` becomes a `yield` fixture with teardown).
- Regenerate: `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` (against post-K10 golden).
- Modify: `docs/HANDOFF.md` (§4 verification contract + §7 closures).

### 3.a — pass_a.json: write source relative to repo root

- [ ] **Step 1: Write the failing test**

Append to `docs/template-analysis/test_extract.py` (anywhere after the imports; group with the other `test_outputs_*` tests if present):

```python
def test_source_is_repo_relative_path():
    """pass_a.json's `source` field must be a POSIX-style path relative
    to the repo root, not an absolute path. Absolute paths flip between
    worktrees and perpetually dirty the file in git. The expected value
    is the committed pre-repair backup used as the Pass A input.
    """
    data = run_extract()
    src = data["source"]
    assert src == "docs/template_wip_new_pre-repair.xlsx", (
        f"source is {src!r}; expected 'docs/template_wip_new_pre-repair.xlsx'"
    )
```

- [ ] **Step 2: Run it to verify it fails**

```bash
cd docs/template-analysis
python -m pytest test_extract.py::test_source_is_repo_relative_path -v
```

Expected: FAIL, with the assertion message showing an absolute `C:\...` path as the actual.

- [ ] **Step 3: Patch `extract.py` to emit the relative source**

Open `docs/template-analysis/extract.py`. Current body of `main()` ends with:

```python
    out = {
        "source": str(src),
        ...
    }
```

Replace `"source": str(src),` with a repo-relative POSIX path. Two-line change. At the top of the file (with the other imports), add:

```python
# Repo-root sentinel: pass_a.json must record the Pass A source as a
# repo-relative POSIX path so the artifact stops flipping between
# worktrees. REPO_ROOT walks up from this file; adjust if extract.py
# ever moves.
REPO_ROOT = Path(__file__).resolve().parent.parent.parent
```

Note: `Path` is already imported (`from pathlib import Path`). Verify this before adding — if it isn't, add the import first.

In `main()`, replace the `"source"` line with:

```python
        "source": Path(src).resolve().relative_to(REPO_ROOT).as_posix(),
```

Rationale: `resolve()` normalizes the input (handles `../` and `.` segments); `relative_to(REPO_ROOT)` fails loudly if someone ever runs Pass A on a file outside the repo (desired — that's a user error); `as_posix()` keeps the output stable on both Windows and POSIX.

- [ ] **Step 4: Run the new test**

```bash
cd docs/template-analysis
python -m pytest test_extract.py::test_source_is_repo_relative_path -v
```

Expected: PASS.

- [ ] **Step 5: Regenerate `pass_a.json` on disk**

The test above already does it as a side effect of calling `run_extract()`. Confirm:

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
head -2 docs/template-analysis/pass_a.json
```

Expected:
```
{
  "source": "docs/template_wip_new_pre-repair.xlsx",
```

- [ ] **Step 6: Run the full test_extract suite**

```bash
cd docs/template-analysis
python -m pytest test_extract.py -v
```

Expected: all pre-existing tests still pass; the new test passes.

### 3.b — conftest.py: WIP session-teardown restore

- [ ] **Step 7: Read the current `_wip_snapshot` fixture to understand what you're changing**

Open `docs/template-analysis/conftest.py` and confirm the current fixture body (lines 38–56 in the committed version) matches:

```python
@pytest.fixture(scope="session", autouse=True)
def _wip_snapshot(tmp_path_factory):
    # Autouse: materialised before any other fixture in the session. ...
    snap_dir = tmp_path_factory.mktemp("wip_snap")
    snap = snap_dir / "template_wip_new.xlsx"
    shutil.copy(WIP, snap)
    actual = hashlib.sha256(snap.read_bytes()).hexdigest()
    if actual != WIP_SHA256:
        warnings.warn(
            f"WIP SHA drift at session start (expected {WIP_SHA256}, got "
            f"{actual}). If the on-disk WIP changed intentionally, update "
            f"WIP_SHA256 in conftest.py in the same commit.",
            stacklevel=2,
        )
    _WIP_SNAPSHOT_HOLDER["path"] = snap
    return snap
```

If the body does not match, **stop** — read the current body and adapt the step below.

- [ ] **Step 8: Rewrite as a `yield` fixture with teardown restore**

Replace the fixture body with:

```python
@pytest.fixture(scope="session", autouse=True)
def _wip_snapshot(tmp_path_factory):
    # Autouse: materialised before any other fixture in the session.
    # Captures the WIP bytes before Spec-1's repaired_wb fixture can
    # clobber them. At session teardown, restores WIP from the snapshot
    # so the on-disk file matches git again (openpyxl's xlsx-as-zip
    # output is not byte-stable across runs, which would otherwise
    # leave WIP perpetually dirty).
    snap_dir = tmp_path_factory.mktemp("wip_snap")
    snap = snap_dir / "template_wip_new.xlsx"
    shutil.copy(WIP, snap)

    actual = hashlib.sha256(snap.read_bytes()).hexdigest()
    if actual != WIP_SHA256:
        warnings.warn(
            f"WIP SHA drift at session start (expected {WIP_SHA256}, got "
            f"{actual}). If the on-disk WIP changed intentionally, update "
            f"WIP_SHA256 in conftest.py in the same commit.",
            stacklevel=2,
        )

    _WIP_SNAPSHOT_HOLDER["path"] = snap
    yield snap
    # Teardown: restore the original bytes so the suite leaves a clean
    # working tree. The Spec-1 contract (repair.py overwrites WIP during
    # the session) is preserved — this only reverts after everything has
    # run.
    shutil.copy(snap, WIP)
```

Only the fixture's return mechanism changed (`return snap` → `yield snap` + teardown copy). Callers of `_wip_snapshot` / `wip_src` are unaffected; `yield` returns the same value in fixture semantics.

- [ ] **Step 9: Make the WIP visibly dirty, then run pytest, then verify it's clean**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain docs/template_wip_new.xlsx
```

(Record the current state — likely `M` from a prior session; if clean, the WIP was already reverted, which is fine.)

```bash
cd docs/template-analysis
python -m pytest
```

Expected: `128 passed, 5 skipped` (127 after K10 plus 1 from Step 1 above). The WIP SHA drift warning is still expected.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain docs/template_wip_new.xlsx
```

Expected: **empty** (no `M`). If `M`, the teardown didn't run; check the yield structure.

### 3.c — qaqc-fixture-broken.xlsx: regenerate against post-K10 golden

- [ ] **Step 10: Regenerate the fixture against the current (post-K10) golden**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd qa-qc-checker/qaqc-tests/fixtures
node make-broken.js
```

Expected output: `Wrote ...qaqc-fixture-broken.xlsx with 4 planted defects` (or whatever the generator currently reports — the count comes from the `DEFECTS` array in `make-broken.js`).

- [ ] **Step 11: Confirm the regenerated fixture still trips the expected rules**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd qa-qc-checker/qaqc-tests
npm test
```

Expected: `104 pass / 0 fail` (unchanged). The integration test cross-checks that each entry in `DEFECTS` produces its claimed rule IDs; a regen that broke this would surface here.

- [ ] **Step 12: Confirm all three dirty-file symptoms are cleared**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain docs/template-analysis/pass_a.json docs/template_wip_new.xlsx qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx
```

Expected: only `pass_a.json` and (possibly) `qaqc-fixture-broken.xlsx` show as modified — both represent intentional staged changes about to land in the Task 3 commit. `template_wip_new.xlsx` must be empty.

### 3.d — HANDOFF updates for S3

- [ ] **Step 13: Update HANDOFF §4 verification contract**

Open `docs/HANDOFF.md`. In §4 "Verification contract", after the three `cd ... && npm test` lines in the fenced block (the ones that already read `tests`, `visualizer-tests`, and `docs/template-analysis`), add the two post-suite cleanliness checks. Replace the current fenced block tail with:

```bash
# Each line from the repo root; each suite must be run from its own directory.
cd tests && npm test                          # => 120 pass / 0 fail
cd visualizer/visualizer-tests && npm test    # => 133 pass / 0 fail
cd qa-qc-checker/qaqc-tests && npm test       # => 104 pass / 0 fail
cd docs/template-analysis && python -m pytest  # => 128 passed / 5 skipped

# After running the Python + Node suites, the working tree stays clean:
git status --porcelain docs/template-analysis/pass_a.json docs/template_wip_new.xlsx
# must be empty
git status --porcelain qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx
# must be empty
```

Also update the `tests/` suite count from `107` to `120` if still stale (per HANDOFF line 464 and §2 of the K10 session's current state — verify current value before editing).

- [ ] **Step 14: Update HANDOFF §7 housekeeping**

In §7, under "Still open:", remove the two bullets that are now closed:
- The `pass_a.json` perpetually-M bullet.
- The `template_wip_new.xlsx` modified-in-place bullet.

Move them (as closures) into the "Cleared on 2026-11-30:" subsection added in Task 1, appending:

```markdown
- `docs/template-analysis/pass_a.json` no longer flips between worktrees.
  `extract.py` now emits `source` as a repo-relative POSIX path
  (`docs/template_wip_new_pre-repair.xlsx`). Regression pinned by
  `test_source_is_repo_relative_path`.
- `docs/template_wip_new.xlsx` is no longer dirty after `pytest`. The
  session-start snapshot fixture in `conftest.py` now yields +
  shutil-copies the snapshot back over WIP at session teardown. Spec-1
  contract preserved (repair.py still overwrites during the session).
  `WIP_SHA256` drift signal retained.
- `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx`
  regenerated against the post-K10 golden; planted-defect rule-trip
  parity verified by the integration suite.
```

- [ ] **Step 15: Final clean-suite verification**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd docs/template-analysis && python -m pytest
```

Expected: `128 passed, 5 skipped`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd qa-qc-checker/qaqc-tests && npm test
```

Expected: `104 pass / 0 fail`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain docs/template-analysis/pass_a.json docs/template_wip_new.xlsx qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx
```

Expected: only `pass_a.json` and `qaqc-fixture-broken.xlsx` show as staged changes (M). `template_wip_new.xlsx` must be empty.

- [ ] **Step 16: Commit Task 3**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add docs/template-analysis/extract.py \
        docs/template-analysis/test_extract.py \
        docs/template-analysis/conftest.py \
        docs/template-analysis/pass_a.json \
        qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx \
        docs/HANDOFF.md
git commit -m "fix(tests): stop test suites from dirtying tracked xlsx + pass_a.json

Three distinct root causes, three targeted fixes in one commit:

pass_a.json: extract.py now writes the source field as a repo-relative
POSIX path (docs/template_wip_new_pre-repair.xlsx) rather than an
absolute Windows path that flipped between worktrees. Regression
pinned by test_source_is_repo_relative_path.

template_wip_new.xlsx: conftest.py _wip_snapshot autouse fixture
converted from return to yield; teardown restores WIP from the
session-start snapshot so openpyxl's non-byte-stable xlsx output
stops leaving the file dirty after pytest. The Spec-1 contract
(repair.py overwrites WIP during the session) is unchanged.
WIP_SHA256 session-start drift check retained.

qaqc-fixture-broken.xlsx: regenerated via make-broken.js against the
post-K10 golden. 104/104 integration tests pass on the new bytes.

HANDOFF §4 gains two git-status-porcelain cleanliness checks; §7
housekeeping bullets for pass_a.json and template_wip_new.xlsx move
to the 'Cleared on 2026-11-30' subsection."
```

---

## Task 4: Final verification sweep

- [ ] **Step 1: Confirm the three commits from this plan are present**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log --oneline -6
```

Expected (top of history; SHAs will differ):
```
<sha> fix(tests): stop test suites from dirtying tracked xlsx + pass_a.json
<sha> docs(handoff): close K10 fix (commit <K10 fix SHA>)   # K10 plan Task 4
<sha> fix(template): replace K-column XLOOKUP array-add with INDEX/MATCH   # K10 plan Task 2
<sha> chore(docs): prune pre-Path-A backup dir + fix stale guide text
<sha> docs(spec): xlsx housekeeping — ...
<sha> docs(handoff): record K10 fix scope + pin Excel MCP; add K10 plan
```

If commits are missing or interleaved with other work, **stop** and reconcile.

- [ ] **Step 2: Run every test suite and confirm all four green**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd tests && npm test
```

Expected: `120 pass / 0 fail` (or current count; must be ≥ pre-plan count).

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd visualizer/visualizer-tests && npm test
```

Expected: `133 pass / 0 fail`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd qa-qc-checker/qaqc-tests && npm test
```

Expected: `104 pass / 0 fail`.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
cd docs/template-analysis && python -m pytest
```

Expected: `128 passed, 5 skipped` (127 from K10 plan + 1 from Task 3.a).

- [ ] **Step 3: Confirm clean working tree**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git status --porcelain
```

Expected: empty (modulo anything explicitly out-of-scope the user is holding in-session; the three previously-dirty xlsx/json entries must all be gone).

- [ ] **Step 4: Confirm characterization baseline unmoved**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git log -1 --oneline -- tests/baseline/engine-baseline.json
```

Expected: `68fc63b`. If this moved, **stop** — a side effect reached the engine and must be investigated before closing.

- [ ] **Step 5: Confirm built-file reproducibility (per HANDOFF §4.3 "Things to check that the suites do not")**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node drainage-calculator/build.js
node visualizer/build-visualizer.js
git status --short drainage-calculator/storm-drain-design-calculator.html visualizer/storm-drain-visualizer.html
```

Expected: no output (built files unchanged — this plan does not touch app source).

- [ ] **Step 6: Confirm single-file / offline rule**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html qa-qc-checker/qa-qc-checker.html
grep -c 'CALC_ENGINE_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html qa-qc-checker/qa-qc-checker.html
```

Expected: every line reports `0`.

- [ ] **Step 7: No commit** — Task 4 is verification only.

---

## Done when

- `docs/template-backups/2026-11-28-pre-path-A-migration/` is gone from `main`.
- `docs/qaqc-checker-guide.md` §Known limitations reflects current `GEO-007` / `GEO-010` behavior.
- `K10` in `docs/template_golden.xlsx` evaluates to `10` in desktop Excel 365; `L10, M10, X10, AY10` evaluate to non-error values (per K10 plan §Done-when).
- `test_k_column_is_non_array_add_pattern` passes (per K10 plan).
- `test_source_is_repo_relative_path` passes.
- All four test suites pass: `tests` (120), `visualizer-tests` (133), `qaqc-tests` (104), `docs/template-analysis` pytest (128 passed, 5 skipped).
- After each suite, `git status --porcelain` reports empty for `pass_a.json`, `template_wip_new.xlsx`, and `qaqc-fixture-broken.xlsx`.
- `tests/baseline/engine-baseline.json` last-touched commit is still `68fc63b`.
- Built files are reproducible and offline (0 `<script src=`, 0 `PLACEHOLDER` on each built file).
- `docs/HANDOFF.md` §2 and §7 reflect three closed items; §4 verification contract has the two new `git status --porcelain` lines.
- Local `main` has four new commits from this plan (S1 + K10 fix + K10 handoff + S3), on top of whatever was already unpushed. Nothing pushed.

---

## Report rather than work around

Stop and report — do not paper over — if any of the following occurs:

1. **A `.py` / `.js` / `.mjs` / `.html` file references a pruned backup.** Task 1 Step 2 surveyed only tracked repo text; if a binary or a generated file in a stale worktree carries a hardcoded reference, the prune may break something. Investigate before continuing.
2. **The K10 plan's Task 1 shows K10 already evaluates to a number.** Close the K10 plan per its own guidance, then skip to Task 3 here. Do not synthesize a fake K10 fix commit.
3. **`shutil.copy` teardown leaves `template_wip_new.xlsx` dirty anyway.** Means openpyxl's rewrite introduced bytes different from the snapshot. If this happens, stop and report — the teardown copy is deterministic (file-to-file byte copy), so a non-clean result means the snapshot source isn't what we think it is.
4. **`make-broken.js` regen produces a fixture whose integration-test rule trips don't match `DEFECTS`.** Means the golden shape changed in a way that invalidates the planted defects. Fix the defects or the generator; do not weaken the test.
5. **A pre-existing pytest or Node test fails that wasn't failing before.** Do not re-record the characterization baseline. The baseline is the behavior guarantee; a red test is a real regression.
6. **The pre-existing pytest `UserWarning` about WIP SHA drift changes shape or text.** The warning is expected and benign; if its text or source line shifts, the conftest change above has a typo. Re-read Step 8.
