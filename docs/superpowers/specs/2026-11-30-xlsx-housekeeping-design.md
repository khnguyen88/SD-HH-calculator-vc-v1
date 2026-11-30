# XLSX housekeeping — Design

Date: 2026-11-30
Related plan (reused verbatim, not restated here):
`docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`

## Problem

Three independent xlsx-related symptoms have accumulated as open items
in `docs/HANDOFF.md`:

1. `docs/template-backups/2026-11-28-pre-path-A-migration/` holds 6 xlsx
   files that were the safety net for the Spec 7b Path A migration. Spec
   7b is merged, pushed, deployed, and end-to-end-verified on
   2026-11-30. No test consumes any of the 6 files. The only
   documentation reference is in `docs/qaqc-checker-guide.md` §Known
   limitations, and it describes a limitation that was already fixed in
   commit `73437cb` (the paragraph is stale).
2. Three tracked files reliably show as modified after running the
   project's test suites, with three distinct root causes:
   - `docs/template-analysis/pass_a.json` — the `source` field is an
     absolute Windows path, rewritten by every `test_extract.py` run
     against whichever working tree ran the suite.
   - `docs/template_wip_new.xlsx` — `repair.py` intentionally overwrites
     WIP during the Spec-1 test run (the Spec-1 contract), and
     openpyxl's xlsx-as-zip output is not byte-identical across runs
     (zip-entry timestamps + core-properties modified time drift).
   - `qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx` — a
     `Bin 5501856 -> 5501856` zero-size diff is currently uncommitted.
     Likely drift from a prior `make-broken.js` regeneration that was
     never committed; needs disposition before the dirty-file fix can
     verify clean.
3. `STORM DRAIN COMPS!K10` returns `#NAME?` in Excel 365 and cascades
   through `L`, `M`, `AY`, `X`. A fully-specified plan already exists
   at `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`.

## Non-goals

- Not restating or modifying the K10 plan — execute it verbatim.
- Not changing the Spec-1 contract documented at
  `docs/template-analysis/conftest.py:3` (repair.py still rewrites WIP
  during the session).
- Not changing `WIP_SHA256` or how session-start drift is detected.
- Not touching backup files outside `2026-11-28-pre-path-A-migration/`:
  `docs/template-analysis/fixtures/robust_minimal.xlsx` and
  `docs/template_wip_new_pre-repair.xlsx` are active test inputs and
  remain untouched.
- Not pursuing deterministic openpyxl output (post-processor to pin
  zip-entry timestamps). The session-teardown restore approach is
  simpler and does not require a new infrastructure layer.
- Not opening new HANDOFF §7 items.

## Design

Three concerns, each landing as its own commit in the order below
(lowest risk first). Each commit is independently revertible.

### S1 — Backup prune + stale guide text (1 commit)

**Files:**
- Remove: `docs/template-backups/2026-11-28-pre-path-A-migration/` (6
  xlsx files) via `git rm -r`.
- Modify: `docs/qaqc-checker-guide.md` — rewrite the "Known
  limitations" section. The GEO-007/GEO-010 bullet (currently lines
  ~81-92) is stale since `73437cb` relaxed both rules. Replacement
  text should document the current behavior:
  - GEO-007 treats a blank `To` column as the outfall sentinel
    (terminating at open water, a culvert, or outside the mapped
    submittal).
  - GEO-010 is `warn` on multi-outfall networks (previously `fail`);
    zero outfalls still fails as a real network-closure error.

**Risk:** reversible via `git revert`; history retains the 6 xlsx bytes.

### S2 — K10 fix (per existing plan)

Owned by `docs/superpowers/plans/2026-11-30-k10-xlookup-fix.md`. That
plan has 4 tasks landing as 1 code commit + 1 handoff commit. This
spec names it as part of the bundle for context; implementation detail
belongs to the plan, which is authoritative.

### S3 — Dirty-file fix (1 commit)

Three root causes, three targeted changes in one commit:

**S3.a — `pass_a.json` absolute path:**
- Modify: `docs/template-analysis/extract.py` — the write of the
  `source` field in `pass_a.json` (currently `extract.py:89`
  `"source": str(src)`) emits a path relative to the repo root
  (`docs/template_wip_new_pre-repair.xlsx`) rather than an absolute
  Windows path. Exact mechanism (convert at call site vs inside
  `extract.py`) deferred to the plan.
- Modify: `docs/template-analysis/pass_a.json` — regenerated with the
  new relative `source` value. Commit the clean bytes.

**S3.b — WIP session-teardown restore:**
- Modify: `docs/template-analysis/conftest.py` — convert `_wip_snapshot`
  from a one-time autouse setup into a `yield`-generator fixture.
  Teardown copies the snapshot back over `WIP` via `shutil.copy`. No
  other fixture semantics change. Spec-1 tests still see
  `repair.py`-mutated WIP during the session.

**S3.c — qaqc-fixture-broken.xlsx disposition:**
- Audit: before touching, run `git diff --word-diff=porcelain` on the
  current modification and spot-check against `make-broken.js`.
  - **If the drift is byproduct** (no planted-defect content change):
    `git checkout HEAD -- qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx`
    and verify. Then check whether any test regenerates the fixture at
    run time (vs only when `make-broken.js` is invoked manually). If
    yes, add a session-teardown restore on the Node side analogous to
    the Python conftest change. If no, no code change needed beyond
    restoration.
  - **If the drift carries real content change** (a planted defect was
    adjusted): stage the current bytes as the new committed state.
    Document this choice in the commit message.

**Risk:** session-teardown restore could mask a legitimate intentional
WIP change. The existing `WIP_SHA256` session-start check in
`conftest.py` remains the drift signal for intentional edits.

## Verification contract

Two new post-suite checks added to `docs/HANDOFF.md §4`:

```bash
cd docs/template-analysis && python -m pytest
git status --porcelain docs/template-analysis/pass_a.json docs/template_wip_new.xlsx
# must be empty

cd qa-qc-checker/qaqc-tests && npm test
git status --porcelain qa-qc-checker/qaqc-tests/fixtures/qaqc-fixture-broken.xlsx
# must be empty
```

If either prints a line, the dirty-file fix regressed.

The K10 fix's own verification contract is in the K10 plan §Done when;
not duplicated here.

## HANDOFF updates (one or two commits, depending on who owns them)

- §2 open items: K10 bullet → `[x]` with resolving commit SHA (owned by
  the K10 plan's §Task 4).
- §7 housekeeping bullets for `pass_a.json` and `template_wip_new.xlsx`
  → closed, with resolving commits (owned by S3's commit).
- §4 verification contract: append the two `git status --porcelain`
  lines above (owned by S3's commit).
- §7 also gains a cleared line for the pruned backup dir (owned by S1's
  commit).

## Acceptance

- `docs/template-backups/2026-11-28-pre-path-A-migration/` no longer
  exists in `main`.
- `docs/qaqc-checker-guide.md` §Known limitations reflects current
  rule behavior (no reference to the pruned backup).
- Running the full Python + Node test suites leaves
  `git status --porcelain` empty for the three previously-dirty files.
- K10 plan's §Done-when conditions all pass (per that plan, not
  restated).
- HANDOFF §2 + §4 + §7 reflect the three closed items.
- Characterization baseline `tests/baseline/engine-baseline.json`
  unchanged (the K10 plan already asserts this; S1 and S3 do not touch
  engine code).
