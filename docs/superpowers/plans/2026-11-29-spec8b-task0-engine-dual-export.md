# Spec 8b — Task 0 (prerequisite): make `calc-engine.js` loadable in Node

> **For agentic workers:** This is a standalone prerequisite task, not part of the
> 8b plan's numbered task list. Execute it **first**, as its own commit, before
> starting any 8b task that runs calculation code outside a browser. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `require()` load `drainage-calculator/lib/calc-engine.js` under Node
without throwing, while leaving browser behavior byte-identical.

**Why this exists.** Spec 8b (the QA/QC Checker) recomputes every imported value
against the shared engine and compares. If any part of that runs headless — a CLI
rule-runner, a test harness that does not boot jsdom, a batch report generator —
it must be able to `require` the engine. Today it cannot:

```
ReferenceError: window is not defined
```

**Scope:** one line of production code plus one test file. Nothing else. Do not
refactor the engine, do not reorganize the export object, do not add a build step.

---

## Read this first: why this is a one-line change

The engine is an IIFE spanning `calc-engine.js:23` (`(function () {`) to
`:1090` (`})();`). Verified on 2026-11-29 by grepping the entire 1090-line file
for `window.`, `document.` and `globalThis`:

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -n "window\.\|document\.\|globalThis" drainage-calculator/lib/calc-engine.js
```

Output is exactly one line:

```
1062:  window.__calcEngine = {
```

**That is the only browser dependency in the file.** There is no DOM access, no
`localStorage`, no timers, no `fetch`. The module header at `:1-8` states this as
a design intent ("No DOM. No SheetJS. No I/O. Computation only."), and the grep
confirms the intent held. So the fix is to make that single assignment
conditional, and nothing else needs to change.

Re-run the grep yourself before you start. If it returns more than that one
line, **stop and reassess** — someone has added a browser dependency since, and
this task's premise no longer holds.

---

## Task 0: dual-export guard

**Files:**
- Modify: `drainage-calculator/lib/calc-engine.js:1062` and `:1089` (the export
  statement and the object's closing brace)
- Test: `tests/engine-node-require.test.mjs` (create)

- [ ] **Step 1: Confirm the current failure is real**

Do not take this document's word for it. Reproduce it:

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node -e "require('./drainage-calculator/lib/calc-engine.js')"
```

Expected: `ReferenceError: window is not defined`, with a stack frame pointing
inside `calc-engine.js`.

If it does **not** throw, the guard already exists — check `git log -- drainage-calculator/lib/calc-engine.js`
and stop; this task is already done.

- [ ] **Step 2: Write the failing test**

Create `tests/engine-node-require.test.mjs`:

```js
// Spec 8b Task 0 — the engine must load under Node, not only in a browser.
//
// The QA/QC Checker recomputes imported values against this engine. If any part
// of that runs headless, `require` has to work. Before the dual-export guard,
// the engine's single `window.__calcEngine = {...}` assignment threw
// ReferenceError the moment the module was evaluated.
//
// This file deliberately exercises the *module boundary*, not the math. The
// math is already covered by run-tests.mjs and pinned by the characterization
// baseline. All this asserts is: it loads, it exports what the browser gets,
// and loading it did not invent a global.

import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push([true, name]);
  } catch (err) {
    results.push([false, name + " -- " + err.message]);
  }
}

test("engine loads under node without throwing", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  assert.equal(typeof engine, "object");
  assert.notEqual(engine, null);
});

test("engine exports the same 54 names the browser destructures", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  const names = Object.keys(engine);
  // The dev HTML destructures every export in one block. If that count drifts
  // without the destructure being updated, the browser gets `undefined` and
  // then a TypeError on first render. Asserting the exact number makes a
  // silent drift loud. If you ADD an export on purpose, bump this number and
  // add the name to the destructure block in the dev file in the same commit.
  assert.equal(names.length, 54, "expected 54 exports, got " + names.length);
});

test("a representative export is callable and returns real numbers", () => {
  const engine = require("../drainage-calculator/lib/calc-engine.js");
  // manningFullFlow is pure arithmetic with no state dependency, so it is safe
  // to call on a freshly-required module before setState has ever been called.
  // 24 in circular, n = 0.013, S = 1%.
  const got = engine.manningFullFlow(0.013, Math.PI * 1 * 1, 24, 0.01);
  assert.equal(got.R, 0.5, "R for a 24 in circle must be D/4 = 0.5 ft");
  assert.ok(got.V > 0 && Number.isFinite(got.V), "V must be a finite positive number");
  assert.ok(got.Qfull > 0 && Number.isFinite(got.Qfull), "Qfull must be finite positive");
});

test("requiring the engine does not create a global named __calcEngine", () => {
  require("../drainage-calculator/lib/calc-engine.js");
  // Under Node the module must hand back its exports via module.exports only.
  // If it also wrote a global, two consumers in one process would share
  // mutable engine state through the back door.
  assert.equal(
    typeof globalThis.__calcEngine,
    "undefined",
    "engine must not attach a global under node",
  );
});

let failed = 0;
for (const [ok, name] of results) {
  console.log((ok ? "  ok   " : "  FAIL ") + name);
  if (!ok) failed++;
}
console.log(`\n${results.length - failed} pass / ${failed} fail`);
process.exit(failed ? 1 : 0);
```

- [ ] **Step 3: Run it and confirm it fails for the right reason**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
node engine-node-require.test.mjs
```

Expected: the process dies on the **import-time** `ReferenceError: window is
not defined` thrown from inside `require`, before any test line prints. That is
the correct failure — the module cannot even be evaluated yet.

- [ ] **Step 4: Apply the guard**

In `drainage-calculator/lib/calc-engine.js`, the export currently begins at line
1062 with:

```js
  window.__calcEngine = {
```

and the object closes at line 1089 with `  };` followed by `})();` at 1090.

Change **only** the opening line and the lines after the closing brace. Replace:

```js
  window.__calcEngine = {
```

with:

```js
  var __engine = {
```

and replace the closing:

```js
  };
})();
```

with:

```js
  };

  // Spec 8b Task 0: the QA/QC Checker recomputes values against this engine
  // headlessly, so the module must load under Node as well as in a browser.
  // Browser consumers are unchanged — they still read window.__calcEngine.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = __engine;
  }
  if (typeof window !== "undefined") {
    window.__calcEngine = __engine;
  }
})();
```

Note the ordering and the `var`: `var __engine` is function-scoped inside the
IIFE, so it cannot leak to the global object in either host. Do **not** use
`globalThis.__calcEngine = __engine` as a shortcut — under Node that creates the
cross-consumer shared-state hazard the fourth test guards against.

- [ ] **Step 5: Run the new test to confirm it passes**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests
node engine-node-require.test.mjs
```

Expected: `4 pass / 0 fail`.

If the 54-export assertion fails, **do not edit the number to match**. Count the
exports, find what was added or removed, and confirm the dev HTML's destructure
block agrees. A mismatch there is the exact bug this assertion exists to catch.

- [ ] **Step 6: Prove the browser path is unchanged**

This is the step that matters. The whole claim is "zero behavior change in the
browser," and it has to be evidenced.

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
node drainage-calculator/build.js
node visualizer/build-visualizer.js

cd tests && npm test
cd ../visualizer/visualizer-tests && npm test
```

Expected: `107 pass / 0 fail` and `133 pass / 0 fail`. The counts must be
**exactly** what they were before your change — this task adds no browser
behavior, so a moved number means you broke something.

The load-bearing part of that run is `engine-characterization.mjs`, which
compares every computed field of 13 seed entries against
`tests/baseline/engine-baseline.json`. **This task must not move a single
baselined value.** If characterization goes red, you changed arithmetic, not
just the export mechanism — revert and re-read Step 4. **Never run
`npm run record-baseline` to clear a failure here.** A re-recorded baseline is
a deleted test.

- [ ] **Step 7: Verify the single-file/offline rule still holds**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
grep -c '<script src=' drainage-calculator/storm-drain-design-calculator.html
grep -c 'CALC_ENGINE_PLACEHOLDER' drainage-calculator/storm-drain-design-calculator.html
git status --short
```

Expected: `0` and `0`. A surviving placeholder means the inline silently failed
and the built file is broken. In `git status`, the built calculator may legitimately
appear as modified; `visualizer/storm-drain-visualizer.html` must **not** appear,
because it is deliberately gitignored (`.gitignore:41-42`) — never `git add -f`
it. The three long-dirty files (`docs/template-analysis/pass_a.json`,
`docs/template_wip_new.xlsx`, `docs/template_golden_temp.xlsx`) are someone's
in-progress work; leave them alone.

- [ ] **Step 8: Commit**

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1
git add drainage-calculator/lib/calc-engine.js \
        drainage-calculator/storm-drain-design-calculator.html \
        tests/engine-node-require.test.mjs
git commit -m "feat(8b): let calc-engine load under node via dual export

The QA/QC Checker recomputes imported values against the shared engine, which
needs to work headless. window.__calcEngine was the engine's only browser
dependency in 1090 lines, so the assignment is now conditional and Node gets
module.exports instead. Browser path unchanged: 107 + 133 green, characterization
baseline untouched."
```

Do **not** add any `Co-Authored-By` or "Generated with" trailer — this repo
forbids LLM attribution in commit messages.

- [ ] **Step 9: Wire the test into the suite**

Open `tests/package.json`, find the `scripts` block, and add the new file to
whatever aggregate script `npm test` runs. Read the existing scripts first and
follow their pattern rather than guessing — `npm test` currently fans out to
`test:unit`, `test:characterize` and `test:ui`. This test is a module-boundary
check, not a unit-math check, so give it its own script name (suggested:
`test:node-require`) and add it to the aggregate.

Then confirm the aggregate picks it up:

```bash
cd /c/_AAA/WS_HH/SD-HH-calculator-vc-v1/tests && npm test
```

Expected: `111 pass / 0 fail` — the previous 107 plus this file's 4.

Commit that separately:

```bash
git add tests/package.json
git commit -m "test(8b): run the node-require guard as part of npm test"
```

---

## Done when

- `node -e "require('./drainage-calculator/lib/calc-engine.js')"` exits silently.
- `cd tests && npm test` reports 111 pass / 0 fail.
- `cd visualizer/visualizer-tests && npm test` reports 133 pass / 0 fail.
- `tests/baseline/engine-baseline.json` is untouched — confirm with
  `git log --oneline -1 -- tests/baseline/engine-baseline.json`, which should
  still show `68fc63b`.
- Both built files contain zero `<script src=` and zero `CALC_ENGINE_PLACEHOLDER`.

Then start the 8b plan proper at
`docs/superpowers/plans/2026-11-28-spec8b-qaqc-checker.md`.
