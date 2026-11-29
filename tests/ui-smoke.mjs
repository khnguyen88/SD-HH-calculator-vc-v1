// UI smoke walk for the BUILT calculator. Clicks every nav tab and every
// per-row "Detail" button, then asserts nothing threw and no console.error
// fired.
//
// Why this exists: Spec 8a moved ~980 lines of engine code out of the dev file
// and relies on a destructure-once block to keep ~200 bare-name call sites
// working. A name the destructure missed produces a ReferenceError only on the
// code path that calls it — which the unit and characterization suites never
// reach, because they call the engine directly instead of rendering. The plan
// covered this with a mandatory manual browser walk. This file automates the
// ReferenceError half of that walk so it runs in CI; it does NOT replace the
// visual half (layout, print output, real xlsx download), which still needs a
// human at a browser.
//
//   node --test ui-smoke.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";

const HERE = dirname(fileURLToPath(import.meta.url));

// Every error the page produces, however it surfaces.
const errors = [];
const record = (where, detail) => errors.push(`[${where}] ${detail}`);

const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (e) => {
  // jsdom reports "Not implemented: window.print" through this channel too.
  // Those are harness limits, not app bugs.
  if (/Not implemented/.test(e.message)) return;
  record("jsdomError", e.stack || e.message);
});
virtualConsole.on("error", (...args) => record("console.error", args.join(" ")));

const html = readFileSync(
  join(HERE, "..", "drainage-calculator", "storm-drain-design-calculator.html"),
  "utf8"
);
const dom = new JSDOM(html, {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole,
  // jsdom has no ResizeObserver, and init() constructs one at DOMContentLoaded.
  // Stub it before the page's scripts parse, or every run fails on a harness
  // gap and the walk never starts. The callback is never invoked because jsdom
  // does no layout — this test is about ReferenceErrors, not resize behavior.
  beforeParse(win) {
    win.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  },
});
const { window } = dom;

window.addEventListener("error", (e) => record("window.onerror", (e.error && e.error.stack) || e.message));
window.addEventListener("unhandledrejection", (e) => record("unhandledrejection", String(e.reason)));

// Print and popup windows are out of jsdom's scope. Stub them so clicking a
// sheet button exercises the sheet *builder* (the part that calls the engine)
// instead of dying on an unimplemented browser API.
window.print = () => {};
window.open = () => null;

const deadline = Date.now() + 5000;
while (!window.__sdc) {
  if (Date.now() > deadline) throw new Error("__sdc never appeared — the app failed to boot");
  await new Promise((r) => setTimeout(r, 25));
}

// Boot errors are the single most likely 8a failure: the destructure block runs
// at module top level, so a missing export throws before anything renders.
test("boots clean", () => {
  assert.deepEqual(errors, [], "errors during boot");
});

const tabIds = window.__sdc.getTabs().map((t) => t.id);

test("every nav tab renders without error", () => {
  const buttons = [...window.document.querySelectorAll("#nav .nav-btn")];
  assert.equal(buttons.length, tabIds.length,
    "nav button count does not match getTabs() — the walk would skip a tab");

  for (let i = 0; i < buttons.length; i++) {
    const before = errors.length;
    buttons[i].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepEqual(errors.slice(before), [],
      `errors while rendering tab "${tabIds[i]}"`);

    const view = window.document.getElementById("view-" + tabIds[i]);
    assert.ok(view, `no #view-${tabIds[i]} element`);
    assert.ok(view.classList.contains("active"), `#view-${tabIds[i]} did not become active`);
    assert.ok(view.textContent.trim().length > 0, `#view-${tabIds[i]} rendered empty`);
  }
});

test("every per-row Detail button builds its sheet without error", () => {
  let clicked = 0;

  for (const id of tabIds) {
    const navButtons = [...window.document.querySelectorAll("#nav .nav-btn")];
    navButtons[tabIds.indexOf(id)].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

    const view = window.document.getElementById("view-" + id);
    const detailButtons = [...view.querySelectorAll(".detail-btn")];

    for (let i = 0; i < detailButtons.length; i++) {
      const before = errors.length;
      detailButtons[i].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      assert.deepEqual(errors.slice(before), [],
        `errors building detail sheet ${i} on tab "${id}"`);

      // openDetailModal replaces #modalBody with the built sheet node. An empty
      // body means the builder returned nothing rather than throwing — a silent
      // failure this test would otherwise pass.
      const body = window.document.getElementById("modalBody");
      assert.ok(body.textContent.trim().length > 0,
        `detail sheet ${i} on tab "${id}" opened empty`);
      clicked++;
    }
  }

  // Seed state has drainage areas, structures, pipes and HGL rows, so a zero
  // here means the selector stopped matching and the test went blind.
  assert.ok(clicked > 0, "no .detail-btn found on any tab — selector is stale");
});

// The seed state leaves rainfall.pipe25Check off, so getTabs() never emits the
// "pipe-sizing-25" and "hgl-25" tabs and the walk above cannot reach them.
// Those two views call calcPipeRow and buildHglRowSheet with an explicit "25yr"
// storm argument — a separate code path. Turn the check on and walk them too,
// otherwise two whole tabs stay unverified.
test("the conditional 25-yr tabs render without error", () => {
  const sdc = window.__sdc;
  sdc.state.rainfall.pipe25Check = true;
  if (sdc.state.rainfall.pipeStorm === "25yr") sdc.state.rainfall.pipeStorm = "10yr";

  // Clicking any nav button runs renderAll, which rebuilds the nav from the
  // freshly computed getTabs().
  window.document.querySelector("#nav .nav-btn")
    .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

  const ids = sdc.getTabs().map((t) => t.id);
  for (const expected of ["pipe-sizing-25", "hgl-25"]) {
    assert.ok(ids.includes(expected), `${expected} did not appear after enabling pipe25Check`);
  }

  const buttons = [...window.document.querySelectorAll("#nav .nav-btn")];
  assert.equal(buttons.length, ids.length, "nav did not rebuild with the 25-yr tabs");

  for (const id of ["pipe-sizing-25", "hgl-25"]) {
    const before = errors.length;
    buttons[ids.indexOf(id)].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepEqual(errors.slice(before), [], `errors while rendering tab "${id}"`);

    const view = window.document.getElementById("view-" + id);
    assert.ok(view && view.textContent.trim().length > 0, `#view-${id} rendered empty`);

    for (const [i, btn] of [...view.querySelectorAll(".detail-btn")].entries()) {
      const mark = errors.length;
      btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      assert.deepEqual(errors.slice(mark), [],
        `errors building detail sheet ${i} on tab "${id}"`);
      assert.ok(window.document.getElementById("modalBody").textContent.trim().length > 0,
        `detail sheet ${i} on tab "${id}" opened empty`);
    }
  }
});

test("no errors accumulated across the whole walk", () => {
  assert.deepEqual(errors, [], "errors during UI walk");
});

test.after(() => window.close());
